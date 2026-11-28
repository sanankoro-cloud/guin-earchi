import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Camera, ChevronDown, ChevronUp, Layers } from 'lucide-react';
import type {
  FloorFinish,
  Opening,
  PlanGeometryMetrics,
  ProjectSpecs,
  RoomBlock,
} from '../types/plan';

interface FloorPlan3DViewerProps {
  rooms: RoomBlock[];
  openings: Opening[];
  metrics: PlanGeometryMetrics;
  specs: ProjectSpecs;
  onCaptureSnapshot?: (dataUrl: string) => void;
  captureRef?: React.MutableRefObject<(() => string | null) | null>;
}

type CameraPreset = 'iso' | 'south' | 'top';
type RoofDisplayMode = 'cutaway' | 'roof' | 'exploded';

const _vec3 = new THREE.Vector3();
const _targetVec3 = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createProceduralTexture(
  kind: FloorFinish | 'stucco' | 'wood_cladding' | 'roof_tiles' | 'roof_slate' | 'roof_epdm',
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (kind === 'parquet' || kind === 'stratifies') {
    ctx.fillStyle = kind === 'parquet' ? '#C49A6C' : '#D5B895';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? 'rgba(110,70,30,0.12)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, y, 256, 31);
      ctx.fillStyle = 'rgba(80,45,15,0.22)';
      ctx.fillRect(0, y + 31, 256, 1);
      const offset = (y / 32) % 2 === 0 ? 64 : 160;
      ctx.fillRect(offset, y, 1, 32);
    }
  } else if (kind === 'carrelage') {
    ctx.fillStyle = '#E5E7EB';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  } else if (kind === 'beton_cire' || kind === 'dalle_brute') {
    ctx.fillStyle = kind === 'beton_cire' ? '#B8BEC7' : '#94A3B8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.05)';
      ctx.fillRect((i * 37) % 256, (i * 73) % 256, 3, 3);
    }
  } else if (kind === 'wood_cladding') {
    ctx.fillStyle = '#A67B5B';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 24) {
      ctx.fillStyle = 'rgba(40,20,5,0.18)';
      ctx.fillRect(x, 0, 2, 256);
    }
  } else if (kind === 'roof_tiles') {
    ctx.fillStyle = '#B45339';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = 'rgba(60,15,5,0.2)';
      ctx.fillRect(0, y, 256, 3);
      for (let x = (y % 64 === 0 ? 0 : 16); x < 256; x += 32) {
        ctx.fillRect(x, y, 2, 32);
      }
    }
  } else if (kind === 'roof_slate') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = 'rgba(15,23,42,0.4)';
      ctx.fillRect(0, y, 256, 2);
      for (let x = (y % 64 === 0 ? 0 : 24); x < 256; x += 48) {
        ctx.fillRect(x, y, 2, 32);
      }
    }
  } else if (kind === 'roof_epdm') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 0, 256, 256);
  } else {
    // stucco
    ctx.fillStyle = '#F3F1EC';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso || 1);
  return tex;
}

export const FloorPlan3DViewer: React.FC<FloorPlan3DViewerProps> = ({
  rooms,
  openings,
  metrics,
  specs,
  onCaptureSnapshot,
  captureRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [roofMode, setRoofMode] = useState<RoofDisplayMode>('cutaway');
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs to share React state cleanly with stable Three.js lifecycle
  const sceneStateRef = useRef({
    roofMode: 'cutaway' as RoofDisplayMode,
    explodeTarget: 0,
    explodeCurrent: 0,
    camAnimActive: false,
    camTargetPos: new THREE.Vector3(16, 14, 18),
    camTargetLook: new THREE.Vector3(0, 1, 0),
  });

  const threeCtxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    foundationGroup: THREE.Group;
    buildingGroup: THREE.Group;
    roofGroup: THREE.Group;
    requestRender: () => void;
    isSoftwareGl: boolean;
    textures: THREE.Texture[];
    materials: THREE.Material[];
    geometries: THREE.BufferGeometry[];
  } | null>(null);

  // Initialize Three.js WebGL context ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('Contexte WebGL indisponible sur ce navigateur.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = container.getBoundingClientRect();
    const initW = Math.max(320, rect.width);
    const initH = Math.max(320, rect.height);
    renderer.setSize(initW, initH);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EEF2F6');
    scene.fog = new THREE.FogExp2('#EEF2F6', 0.009);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.2, 250);
    camera.position.set(16, 14, 18);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 4;
    controls.maxDistance = 65;

    // 3-point warm/cool architectural lighting
    const hemiLight = new THREE.HemisphereLight('#DCEBFF', '#8C7A6B', 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF5E4', 1.85);
    keyLight.position.set(18, 26, 16);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 75;
    keyLight.shadow.camera.left = -22;
    keyLight.shadow.camera.right = 22;
    keyLight.shadow.camera.top = 22;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#CFE4FF', 0.55);
    rimLight.position.set(-16, 12, -16);
    scene.add(rimLight);

    // Subtle ground lawn & architectural grid
    const groundGeo = new THREE.PlaneGeometry(180, 180);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      roughness: 0.94,
      metalness: 0.0,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.01;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const gridHelper = new THREE.GridHelper(60, 60, '#CBD5E1', '#D9E1EC');
    gridHelper.position.y = 0.005;
    (gridHelper.material as THREE.Material).transparent = true;
    (gridHelper.material as THREE.Material).opacity = 0.65;
    scene.add(gridHelper);

    const foundationGroup = new THREE.Group();
    const buildingGroup = new THREE.Group();
    const roofGroup = new THREE.Group();
    scene.add(foundationGroup);
    scene.add(buildingGroup);
    scene.add(roofGroup);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const st = sceneStateRef.current;
        let needsFollowup = false;

        // Smooth exploded-view transition
        if (Math.abs(st.explodeCurrent - st.explodeTarget) > 0.003) {
          st.explodeCurrent = THREE.MathUtils.damp(
            st.explodeCurrent,
            st.explodeTarget,
            7,
            delta
          );
          buildingGroup.position.y = st.explodeCurrent * 1.4;
          roofGroup.position.y = st.explodeCurrent * 3.4;
          needsFollowup = true;
        } else {
          st.explodeCurrent = st.explodeTarget;
          buildingGroup.position.y = st.explodeCurrent * 1.4;
          roofGroup.position.y = st.explodeCurrent * 3.4;
        }

        // Smooth camera preset transition
        if (st.camAnimActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, st.camTargetPos.x, 6, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, st.camTargetPos.y, 6, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, st.camTargetPos.z, 6, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, st.camTargetLook.x, 6, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, st.camTargetLook.y, 6, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, st.camTargetLook.z, 6, delta);

          if (camera.position.distanceTo(st.camTargetPos) < 0.05) {
            st.camAnimActive = false;
          } else {
            needsFollowup = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsFollowup) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const onControlsStart = () => {
      sceneStateRef.current.camAnimActive = false;
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', requestRender);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError('Le contexte 3D WebGL a été interrompu.');
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(300, entry.contentRect.width);
      const h = Math.max(300, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    threeCtxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      foundationGroup,
      buildingGroup,
      roofGroup,
      requestRender,
      isSoftwareGl,
      textures: [],
      materials: [],
      geometries: [],
    };

    if (captureRef) {
      captureRef.current = () => {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      };
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      groundGeo.dispose();
      groundMat.dispose();
      envTex.dispose();
      if (threeCtxRef.current) {
        threeCtxRef.current.geometries.forEach((g) => g.dispose());
        threeCtxRef.current.materials.forEach((m) => m.dispose());
        threeCtxRef.current.textures.forEach((t) => t.dispose());
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      threeCtxRef.current = null;
      if (captureRef) captureRef.current = null;
    };
  }, [captureRef]);

  // Rebuild architectural geometry whenever rooms, openings, or specs change
  useEffect(() => {
    const ctx = threeCtxRef.current;
    if (!ctx) return;

    const {
      foundationGroup,
      buildingGroup,
      roofGroup,
      geometries,
      materials,
      textures,
      renderer,
      isSoftwareGl,
      requestRender,
    } = ctx;

    // Clear previous scene meshes
    [foundationGroup, buildingGroup, roofGroup].forEach((grp) => {
      while (grp.children.length > 0) {
        grp.remove(grp.children[0]);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;

    if (rooms.length === 0) {
      requestRender();
      return;
    }

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const bb = metrics.boundingBox;
    const centerX = (bb.minX + bb.maxX) / 2;
    const centerZ = (bb.minY + bb.maxY) / 2;

    // Shared PBR textures & materials
    const exteriorWallTex = createProceduralTexture(
      specs.structureMaterial === 'ossature_bois' ? 'wood_cladding' : 'stucco',
      maxAniso
    );
    textures.push(exteriorWallTex);

    const extWallMat = new THREE.MeshStandardMaterial({
      map: exteriorWallTex,
      roughness: specs.structureMaterial === 'ossature_bois' ? 0.78 : 0.85,
      metalness: 0.02,
    });
    const intWallMat = new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      roughness: 0.88,
      metalness: 0.0,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#64748B',
      roughness: 0.9,
      metalness: 0.05,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.35,
      metalness: 0.75,
    });
    const doorWoodMat = new THREE.MeshStandardMaterial({
      color: '#8B5A2B',
      roughness: 0.65,
      metalness: 0.05,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#CBE7FF',
      roughness: 0.06,
      metalness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.82,
      transparent: true,
      opacity: isSoftwareGl ? 0.42 : 1,
      ior: 1.5,
      thickness: 0.15,
      depthWrite: false,
    });
    materials.push(extWallMat, intWallMat, plinthMat, frameMat, doorWoodMat, glassMat);

    // Contact shadow plane + Foundation Slab
    const slabH = 0.28;
    for (const r of rooms) {
      const slabGeo = new THREE.BoxGeometry(r.width + 0.16, slabH, r.depth + 0.16);
      geometries.push(slabGeo);
      const slabMesh = new THREE.Mesh(slabGeo, plinthMat);
      slabMesh.position.set(
        r.x + r.width / 2 - centerX,
        slabH / 2,
        r.y + r.depth / 2 - centerZ
      );
      slabMesh.castShadow = true;
      slabMesh.receiveShadow = true;
      foundationGroup.add(slabMesh);

      // Room Floor Surface (offset +0.02m above slab to avoid Z-fighting)
      const floorTex = createProceduralTexture(r.floorFinish, maxAniso);
      floorTex.repeat.set(Math.max(1, r.width / 2), Math.max(1, r.depth / 2));
      textures.push(floorTex);
      const floorMat = new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: r.floorFinish === 'carrelage' || r.floorFinish === 'beton_cire' ? 0.35 : 0.68,
        metalness: 0.04,
      });
      materials.push(floorMat);

      const floorGeo = new THREE.BoxGeometry(r.width - 0.04, 0.03, r.depth - 0.04);
      geometries.push(floorGeo);
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.position.set(
        r.x + r.width / 2 - centerX,
        slabH + 0.02,
        r.y + r.depth / 2 - centerZ
      );
      floorMesh.receiveShadow = true;
      buildingGroup.add(floorMesh);
    }

    // Build extruded walls with REAL cutout openings!
    const roomMap = new Map(rooms.map((r) => [r.id, r]));

    for (const seg of metrics.wallSegments) {
      const isHoriz = Math.abs(seg.y1 - seg.y2) < 0.02;
      const segLen = seg.length;
      if (segLen < 0.08) continue;

      const primaryRoom = roomMap.get(seg.roomIds[0]);
      const wallHeight = primaryRoom ? primaryRoom.height : 2.5;
      const wallThick = seg.isExterior ? 0.22 : 0.11;

      // Find all openings sitting on this wall segment
      const segMin = isHoriz ? Math.min(seg.x1, seg.x2) : Math.min(seg.y1, seg.y2);
      const segMax = isHoriz ? Math.max(seg.x1, seg.x2) : Math.max(seg.y1, seg.y2);
      const segAxisCoord = isHoriz ? seg.y1 : seg.x1;

      const matchedOpenings: {
        op: Opening;
        localStart: number;
        localEnd: number;
      }[] = [];

      for (const op of openings) {
        const rm = roomMap.get(op.roomId);
        if (!rm) continue;
        const opIsHoriz = op.edge === 'top' || op.edge === 'bottom';
        if (opIsHoriz !== isHoriz) continue;

        const opCoord =
          op.edge === 'top'
            ? rm.y
            : op.edge === 'bottom'
            ? rm.y + rm.depth
            : op.edge === 'left'
            ? rm.x
            : rm.x + rm.width;

        if (Math.abs(opCoord - segAxisCoord) > 0.08) continue;

        const opWorldStart = (isHoriz ? rm.x : rm.y) + op.offset;
        const opWorldEnd = opWorldStart + op.width;
        if (opWorldEnd > segMin + 0.05 && opWorldStart < segMax - 0.05) {
          const localStart = Math.max(0.04, opWorldStart - segMin);
          const localEnd = Math.min(segLen - 0.04, opWorldEnd - segMin);
          if (localEnd - localStart > 0.25) {
            matchedOpenings.push({ op, localStart, localEnd });
          }
        }
      }

      // Build 2D wall shape with holes
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(segLen, 0);
      shape.lineTo(segLen, wallHeight);
      shape.lineTo(0, wallHeight);
      shape.closePath();

      for (const { op, localStart, localEnd } of matchedOpenings) {
        const sill = Math.max(0.01, op.sillHeight);
        const top = Math.min(wallHeight - 0.05, sill + op.height);
        if (top <= sill + 0.1) continue;

        const hole = new THREE.Path();
        hole.moveTo(localStart, sill);
        hole.lineTo(localEnd, sill);
        hole.lineTo(localEnd, top);
        hole.lineTo(localStart, top);
        hole.closePath();
        shape.holes.push(hole);
      }

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: wallThick,
        bevelEnabled: false,
      });
      extrudeGeo.translate(0, 0, -wallThick / 2);
      geometries.push(extrudeGeo);

      const wallMesh = new THREE.Mesh(
        extrudeGeo,
        seg.isExterior ? extWallMat : intWallMat
      );
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;

      if (isHoriz) {
        wallMesh.position.set(segMin - centerX, slabH, segAxisCoord - centerZ);
      } else {
        wallMesh.rotation.y = -Math.PI / 2;
        wallMesh.position.set(segAxisCoord - centerX, slabH, segMin - centerZ);
      }
      buildingGroup.add(wallMesh);

      // Composite 3-part window/door frames inside each cutout
      for (const { op, localStart, localEnd } of matchedOpenings) {
        const w = localEnd - localStart;
        const h = Math.min(wallHeight - 0.06, op.sillHeight + op.height) - op.sillHeight;
        if (h <= 0.1) continue;

        const opGroup = new THREE.Group();
        const midLocal = (localStart + localEnd) / 2;
        const baseY = slabH + op.sillHeight;

        const frameThickness = 0.045;
        const frameDepth = wallThick + 0.03;

        // Top & bottom frame bars
        const hBarGeo = new THREE.BoxGeometry(w, frameThickness, frameDepth);
        geometries.push(hBarGeo);
        const topBar = new THREE.Mesh(hBarGeo, frameMat);
        topBar.position.set(0, h - frameThickness / 2, 0);
        const botBar = new THREE.Mesh(hBarGeo, frameMat);
        botBar.position.set(0, frameThickness / 2, 0);
        opGroup.add(topBar, botBar);

        // Left & right frame bars
        const vBarGeo = new THREE.BoxGeometry(frameThickness, h, frameDepth);
        geometries.push(vBarGeo);
        const leftBar = new THREE.Mesh(vBarGeo, frameMat);
        leftBar.position.set(-w / 2 + frameThickness / 2, h / 2, 0);
        const rightBar = new THREE.Mesh(vBarGeo, frameMat);
        rightBar.position.set(w / 2 - frameThickness / 2, h / 2, 0);
        opGroup.add(leftBar, rightBar);

        if (op.kind === 'window' || op.kind === 'bay_window') {
          const paneGeo = new THREE.BoxGeometry(
            Math.max(0.1, w - frameThickness * 2),
            Math.max(0.1, h - frameThickness * 2),
            0.025
          );
          geometries.push(paneGeo);
          const pane = new THREE.Mesh(paneGeo, glassMat);
          pane.position.set(0, h / 2, 0);
          pane.renderOrder = 2;
          opGroup.add(pane);
        } else {
          // Door leaf
          const leafGeo = new THREE.BoxGeometry(
            Math.max(0.1, w - frameThickness * 2),
            Math.max(0.1, h - frameThickness),
            0.045
          );
          geometries.push(leafGeo);
          const leaf = new THREE.Mesh(
            leafGeo,
            op.kind === 'exterior_door' ? frameMat : doorWoodMat
          );
          leaf.position.set(0, h / 2, 0);
          leaf.castShadow = true;
          opGroup.add(leaf);
        }

        if (isHoriz) {
          opGroup.position.set(segMin + midLocal - centerX, baseY, segAxisCoord - centerZ);
        } else {
          opGroup.rotation.y = -Math.PI / 2;
          opGroup.position.set(segAxisCoord - centerX, baseY, segMin + midLocal - centerZ);
        }
        buildingGroup.add(opGroup);
      }
    }

    // Roof Assembly (pitched 2-slope roof or flat EPDM parapet)
    const maxWallH = rooms.reduce((m, r) => Math.max(m, r.height), 2.5);
    const roofBaseY = slabH + maxWallH;
    const roofW = bb.width + 0.7;
    const roofD = bb.depth + 0.7;

    if (specs.roofType === 'toit_plat_epdm') {
      const epdmTex = createProceduralTexture('roof_epdm', maxAniso);
      textures.push(epdmTex);
      const epdmMat = new THREE.MeshStandardMaterial({
        map: epdmTex,
        roughness: 0.88,
        metalness: 0.05,
      });
      materials.push(epdmMat);
      const flatGeo = new THREE.BoxGeometry(roofW - 0.3, 0.24, roofD - 0.3);
      geometries.push(flatGeo);
      const flatMesh = new THREE.Mesh(flatGeo, epdmMat);
      flatMesh.position.set(0, roofBaseY + 0.12, 0);
      flatMesh.castShadow = true;
      flatMesh.receiveShadow = true;
      roofGroup.add(flatMesh);
    } else {
      const roofTex = createProceduralTexture(
        specs.roofType === 'ardoise' ? 'roof_slate' : 'roof_tiles',
        maxAniso
      );
      roofTex.repeat.set(4, 3);
      textures.push(roofTex);
      const roofMat = new THREE.MeshStandardMaterial({
        map: roofTex,
        roughness: 0.72,
        metalness: 0.08,
      });
      materials.push(roofMat);

      const ridgeH = Math.min(2.8, Math.max(1.4, Math.min(roofW, roofD) * 0.25));
      const shape = new THREE.Shape();
      shape.moveTo(-roofD / 2, 0);
      shape.lineTo(roofD / 2, 0);
      shape.lineTo(0, ridgeH);
      shape.closePath();

      const gableGeo = new THREE.ExtrudeGeometry(shape, {
        depth: roofW,
        bevelEnabled: false,
      });
      gableGeo.rotateY(Math.PI / 2);
      gableGeo.translate(-roofW / 2, roofBaseY, 0);
      geometries.push(gableGeo);

      const roofMesh = new THREE.Mesh(gableGeo, roofMat);
      roofMesh.castShadow = true;
      roofMesh.receiveShadow = true;
      roofGroup.add(roofMesh);
    }

    roofGroup.visible = sceneStateRef.current.roofMode !== 'cutaway';

    // Aim OrbitControls at building center
    ctx.controls.target.set(0, 1.2, 0);
    requestRender();
  }, [rooms, openings, metrics, specs]);

  // Sync Roof Display Mode & Exploded Slider
  useEffect(() => {
    const ctx = threeCtxRef.current;
    if (!ctx) return;
    sceneStateRef.current.roofMode = roofMode;
    ctx.roofGroup.visible = roofMode !== 'cutaway';
    const targetExplode = roofMode === 'exploded' ? Math.max(0.5, explodeFactor) : explodeFactor;
    sceneStateRef.current.explodeTarget = targetExplode;
    ctx.requestRender();
  }, [roofMode, explodeFactor]);

  const setCameraPreset = (preset: CameraPreset) => {
    const ctx = threeCtxRef.current;
    if (!ctx) return;
    const span = Math.max(10, metrics.boundingBox.width, metrics.boundingBox.depth);
    const st = sceneStateRef.current;
    st.camTargetLook.set(0, 1.2, 0);
    if (preset === 'iso') {
      st.camTargetPos.set(span * 1.1, span * 0.85, span * 1.15);
    } else if (preset === 'south') {
      st.camTargetPos.set(0, span * 0.45, span * 1.35);
    } else {
      st.camTargetPos.set(0.01, span * 1.5, 0.01);
    }
    st.camAnimActive = true;
    ctx.requestRender();
  };

  const handleCapturePng = () => {
    const ctx = threeCtxRef.current;
    if (!ctx) return;
    ctx.renderer.render(ctx.scene, ctx.camera);
    const dataUrl = ctx.renderer.domElement.toDataURL('image/png');
    if (onCaptureSnapshot) {
      onCaptureSnapshot(dataUrl);
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `Rendu_3D_${specs.projectName.replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="relative w-full h-[calc(100vh-12rem)] min-h-[600px] border border-slate-200 rounded-lg overflow-hidden bg-slate-100">
      {/* Isolated Three.js Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal Top-Left Semantic Overlay */}
      <div className="pointer-events-none absolute top-4 left-4 bg-white/95 border border-slate-200 rounded-md px-3 py-2 text-xs text-slate-700">
        <div className="font-semibold text-slate-900">{specs.projectName} · Maquette 3D</div>
        <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
          {metrics.habitableArea.toFixed(1)} m² hab. · Glisser pour pivoter · Molette pour zoomer
        </div>
      </div>

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6">
          <div className="max-w-md bg-white border border-slate-200 rounded-lg p-6 text-center">
            <h3 className="text-sm font-semibold text-slate-900">Rendu 3D suspendu</h3>
            <p className="mt-1 text-xs text-slate-600">{webglError}</p>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion, No backdrop-filter over WebGL) */}
      <div
        className="absolute left-1/2 -translate-x-1/2 z-10 transition-transform duration-200 ease-out"
        style={{
          bottom: '20px',
          maxWidth: 'min(920px, 94vw)',
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% - 28px))'
            : 'translate(-50%, 0)',
        }}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-900 text-white text-[11px] font-medium rounded-t-md border border-b-0 border-slate-700"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                Afficher les contrôles 3D
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                Masquer les contrôles
              </>
            )}
          </button>
        </div>

        <div className="bg-slate-900/95 text-white border border-slate-700 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-center gap-4">
          {/* Roof / Section Mode */}
          <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-md">
            <button
              type="button"
              onClick={() => {
                setRoofMode('cutaway');
                setExplodeFactor(0);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                roofMode === 'cutaway' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Maquette ouverte
            </button>
            <button
              type="button"
              onClick={() => {
                setRoofMode('roof');
                setExplodeFactor(0);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                roofMode === 'roof' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Avec toiture
            </button>
            <button
              type="button"
              onClick={() => {
                setRoofMode('exploded');
                setExplodeFactor(0.85);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                roofMode === 'exploded' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Vue éclatée
            </button>
          </div>

          {/* Exploded slider */}
          <div className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <label className="text-xs text-slate-300 whitespace-nowrap">Éclaté</label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={explodeFactor}
              onChange={(e) => {
                const v = Number(e.target.value);
                setExplodeFactor(v);
                if (v > 0 && roofMode === 'cutaway') {
                  setRoofMode('exploded');
                }
              }}
              className="w-24 accent-blue-500 cursor-pointer"
            />
          </div>

          {/* Camera Presets */}
          <div className="flex items-center gap-1 border-l border-slate-700 pl-3">
            <button
              type="button"
              onClick={() => setCameraPreset('iso')}
              className="px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 rounded whitespace-nowrap"
            >
              Isométrique
            </button>
            <button
              type="button"
              onClick={() => setCameraPreset('south')}
              className="px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 rounded whitespace-nowrap"
            >
              Façade
            </button>
            <button
              type="button"
              onClick={() => setCameraPreset('top')}
              className="px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 rounded whitespace-nowrap"
            >
              Aérienne
            </button>
          </div>

          {/* PNG Render Capture */}
          <button
            type="button"
            onClick={handleCapturePng}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold rounded transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Capturer PNG
          </button>
        </div>
      </div>
    </div>
  );
};
