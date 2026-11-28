import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  DoorOpen,
  Grid3x3,
  HelpCircle,
  Maximize2,
  MousePointer2,
  Plus,
  RectangleHorizontal,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ARCHITECT_GLOSSARY } from '../data/glossary';
import { InfoTooltip } from './InfoTooltip';
import {
  OPENING_DEFAULTS,
  PLAN_TEMPLATES,
  ROOM_CATALOG,
  ROOM_CATALOG_MAP,
} from '../data/presets';
import type {
  FloorFinish,
  Opening,
  OpeningKind,
  Orientation,
  PlanGeometryMetrics,
  RoomBlock,
  RoomType,
  WallEdge,
  WallFinish,
} from '../types/plan';

type EditorTool = 'select' | OpeningKind;

interface FloorPlan2DEditorProps {
  rooms: RoomBlock[];
  openings: Opening[];
  metrics: PlanGeometryMetrics;
  onChangeRooms: (rooms: RoomBlock[]) => void;
  onChangeOpenings: (openings: Opening[]) => void;
  onLoadTemplate: (templateId: string) => void;
}

interface SnapGuide {
  axis: 'x' | 'y';
  coord: number;
}

type DragState =
  | {
      mode: 'move';
      roomId: string;
      startMouseX: number;
      startMouseY: number;
      origX: number;
      origY: number;
    }
  | {
      mode: 'resize-e' | 'resize-s' | 'resize-se';
      roomId: string;
      startMouseX: number;
      startMouseY: number;
      origW: number;
      origD: number;
    }
  | {
      mode: 'pan';
      startClientX: number;
      startClientY: number;
      origOffsetX: number;
      origOffsetY: number;
    };

function roundStep(val: number, step: number): number {
  return Math.round(val / step) * step;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const FloorPlan2DEditor: React.FC<FloorPlan2DEditorProps> = ({
  rooms,
  openings,
  metrics,
  onChangeRooms,
  onChangeOpenings,
  onLoadTemplate,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<EditorTool>('select');
  const [snapStep, setSnapStep] = useState<0.25 | 0.1>(0.25);
  const [zoom, setZoom] = useState<number>(48); // px per meter
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 80, y: 60 });
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });
  const hasAutoCenteredRef = useRef<boolean>(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(
    rooms[0]?.id ?? null
  );
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [guideMode, setGuideMode] = useState<boolean>(true);
  const [canvasTooltip, setCanvasTooltip] = useState<{
    x: number;
    y: number;
    title: string;
    detail: string;
    metric: string;
    tip: string;
  } | null>(null);
  const [hoverOpeningPreview, setHoverOpeningPreview] = useState<{
    roomId: string;
    edge: WallEdge;
    offset: number;
    kind: OpeningKind;
    width: number;
  } | null>(null);

  const dragRef = useRef<DragState | null>(null);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId]
  );
  const selectedOpening = useMemo(
    () => openings.find((o) => o.id === selectedOpeningId) ?? null,
    [openings, selectedOpeningId]
  );

  // Center view on bounding box
  const centerView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const bb = metrics.boundingBox;
    const targetZoom = Math.max(
      24,
      Math.min(
        70,
        Math.floor(
          Math.min(
            (rect.width - 120) / Math.max(6, bb.width),
            (rect.height - 120) / Math.max(6, bb.depth)
          )
        )
      )
    );
    setZoom(targetZoom);
    setPan({
      x: (rect.width - bb.width * targetZoom) / 2 - bb.minX * targetZoom,
      y: (rect.height - bb.depth * targetZoom) / 2 - bb.minY * targetZoom,
    });
  }, [metrics.boundingBox]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.floor(entry.contentRect.width);
      const h = Math.floor(entry.contentRect.height);
      if (w > 0 && h > 0) {
        setContainerSize({ w, h });
        if (!hasAutoCenteredRef.current) {
          hasAutoCenteredRef.current = true;
          centerView();
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [centerView]);

  // Add a magnetic room block either at a given world point or smartly snapped adjacent
  const addRoomBlock = useCallback(
    (type: RoomType, worldPos?: { x: number; y: number }) => {
      const preset = ROOM_CATALOG_MAP[type];
      const countOfType = rooms.filter((r) => r.type === type).length + 1;
      const newName =
        countOfType > 1 ? `${preset.label} ${countOfType}` : preset.label;

      let x = 3;
      let y = 3;
      if (worldPos) {
        x = roundStep(worldPos.x - preset.defaultWidth / 2, snapStep);
        y = roundStep(worldPos.y - preset.defaultDepth / 2, snapStep);
      } else if (rooms.length > 0) {
        // Place magnetically flush to the right of the rightmost room or below
        const anchor = rooms.find((r) => r.id === selectedRoomId) ?? rooms[rooms.length - 1];
        x = roundStep(anchor.x + anchor.width, snapStep);
        y = roundStep(anchor.y, snapStep);
      }

      const newRoom: RoomBlock = {
        id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        name: newName,
        x,
        y,
        width: preset.defaultWidth,
        depth: preset.defaultDepth,
        height: 2.5,
        floorFinish: preset.floorFinish,
        wallFinish: preset.wallFinish,
        orientation: 'S',
      };

      onChangeRooms([...rooms, newRoom]);
      setSelectedRoomId(newRoom.id);
      setSelectedOpeningId(null);
      setTool('select');
    },
    [rooms, selectedRoomId, snapStep, onChangeRooms]
  );

  // Magnetic snapping helper for dragging rooms
  const applyMagneticSnap = useCallback(
    (
      movingId: string,
      rawX: number,
      rawY: number,
      width: number,
      depth: number
    ): { x: number; y: number; guides: SnapGuide[] } => {
      const threshold = 0.45; // meters
      let bestDx = Infinity;
      let bestDy = Infinity;
      let snappedX = roundStep(rawX, snapStep);
      let snappedY = roundStep(rawY, snapStep);
      const guides: SnapGuide[] = [];

      const others = rooms.filter((r) => r.id !== movingId);
      for (const other of others) {
        const xTargets = [
          { myEdge: rawX, target: other.x },
          { myEdge: rawX, target: other.x + other.width },
          { myEdge: rawX + width, target: other.x },
          { myEdge: rawX + width, target: other.x + other.width },
        ];
        for (const cand of xTargets) {
          const diff = cand.target - cand.myEdge;
          if (Math.abs(diff) < threshold && Math.abs(diff) < Math.abs(bestDx)) {
            bestDx = diff;
            snappedX = rawX + diff;
          }
        }

        const yTargets = [
          { myEdge: rawY, target: other.y },
          { myEdge: rawY, target: other.y + other.depth },
          { myEdge: rawY + depth, target: other.y },
          { myEdge: rawY + depth, target: other.y + other.depth },
        ];
        for (const cand of yTargets) {
          const diff = cand.target - cand.myEdge;
          if (Math.abs(diff) < threshold && Math.abs(diff) < Math.abs(bestDy)) {
            bestDy = diff;
            snappedY = rawY + diff;
          }
        }
      }

      if (Math.abs(bestDx) < threshold) {
        guides.push({
          axis: 'x',
          coord: Math.abs(snappedX - rawX - bestDx) < 0.01 ? snappedX : snappedX,
        });
      }
      if (Math.abs(bestDy) < threshold) {
        guides.push({ axis: 'y', coord: snappedY });
      }

      return {
        x: Math.round(snappedX * 100) / 100,
        y: Math.round(snappedY * 100) / 100,
        guides,
      };
    },
    [rooms, snapStep]
  );

  // Screen <-> World conversions
  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  // Detect closest wall edge for placing openings
  const findWallHit = useCallback(
    (wx: number, wy: number, kind: OpeningKind) => {
      const def = OPENING_DEFAULTS[kind];
      let bestDist = 0.55; // max 0.55m from wall
      let hit: {
        roomId: string;
        edge: WallEdge;
        offset: number;
        kind: OpeningKind;
        width: number;
      } | null = null;

      for (const r of rooms) {
        const edges: { edge: WallEdge; dist: number; span: number; rawPos: number }[] = [
          { edge: 'top', dist: Math.abs(wy - r.y), span: r.width, rawPos: wx - r.x },
          {
            edge: 'bottom',
            dist: Math.abs(wy - (r.y + r.depth)),
            span: r.width,
            rawPos: wx - r.x,
          },
          { edge: 'left', dist: Math.abs(wx - r.x), span: r.depth, rawPos: wy - r.y },
          {
            edge: 'right',
            dist: Math.abs(wx - (r.x + r.width)),
            span: r.depth,
            rawPos: wy - r.y,
          },
        ];

        for (const e of edges) {
          if (e.rawPos >= -0.3 && e.rawPos <= e.span + 0.3 && e.dist < bestDist) {
            bestDist = e.dist;
            const opW = Math.min(def.width, Math.max(0.6, e.span - 0.2));
            const offset = clamp(
              roundStep(e.rawPos - opW / 2, 0.1),
              0.1,
              Math.max(0.1, e.span - opW - 0.1)
            );
            hit = {
              roomId: r.id,
              edge: e.edge,
              offset: Math.round(offset * 100) / 100,
              kind,
              width: Math.round(opW * 100) / 100,
            };
          }
        }
      }
      return hit;
    },
    [rooms]
  );

  // Hit-test existing opening
  const findOpeningAt = useCallback(
    (wx: number, wy: number): Opening | null => {
      for (let i = openings.length - 1; i >= 0; i--) {
        const op = openings[i];
        const r = rooms.find((rm) => rm.id === op.roomId);
        if (!r) continue;
        let ox = r.x;
        let oy = r.y;
        let ow = 0.4;
        let oh = 0.4;
        if (op.edge === 'top') {
          ox = r.x + op.offset;
          oy = r.y - 0.25;
          ow = op.width;
          oh = 0.5;
        } else if (op.edge === 'bottom') {
          ox = r.x + op.offset;
          oy = r.y + r.depth - 0.25;
          ow = op.width;
          oh = 0.5;
        } else if (op.edge === 'left') {
          ox = r.x - 0.25;
          oy = r.y + op.offset;
          ow = 0.5;
          oh = op.width;
        } else {
          ox = r.x + r.width - 0.25;
          oy = r.y + op.offset;
          ow = 0.5;
          oh = op.width;
        }
        if (wx >= ox && wx <= ox + ow && wy >= oy && wy <= oy + oh) {
          return op;
        }
      }
      return null;
    },
    [openings, rooms]
  );

  // Hit-test wall segments (exterior load-bearing vs interior partition)
  const findWallSegmentAt = useCallback(
    (wx: number, wy: number) => {
      const tol = 0.22;
      for (const seg of metrics.wallSegments) {
        const minX = Math.min(seg.x1, seg.x2) - tol;
        const maxX = Math.max(seg.x1, seg.x2) + tol;
        const minY = Math.min(seg.y1, seg.y2) - tol;
        const maxY = Math.max(seg.y1, seg.y2) + tol;
        if (wx >= minX && wx <= maxX && wy >= minY && wy <= maxY) {
          return seg;
        }
      }
      return null;
    },
    [metrics.wallSegments]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);

    if (e.button === 1 || e.altKey) {
      dragRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origOffsetX: pan.x,
        origOffsetY: pan.y,
      };
      return;
    }

    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);

    // Placement mode for openings
    if (tool !== 'select') {
      const hit = findWallHit(wx, wy, tool);
      if (hit) {
        const def = OPENING_DEFAULTS[tool];
        const newOpening: Opening = {
          id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          roomId: hit.roomId,
          edge: hit.edge,
          offset: hit.offset,
          kind: tool,
          width: hit.width,
          height: def.height,
          sillHeight: def.sillHeight,
        };
        onChangeOpenings([...openings, newOpening]);
        setSelectedOpeningId(newOpening.id);
        setSelectedRoomId(hit.roomId);
      }
      return;
    }

    // Check resize handles on currently selected room
    if (selectedRoom) {
      const handleSizeM = 12 / zoom;
      const rightX = selectedRoom.x + selectedRoom.width;
      const bottomY = selectedRoom.y + selectedRoom.depth;
      const midX = selectedRoom.x + selectedRoom.width / 2;
      const midY = selectedRoom.y + selectedRoom.depth / 2;

      if (Math.hypot(wx - rightX, wy - bottomY) < handleSizeM * 1.3) {
        dragRef.current = {
          mode: 'resize-se',
          roomId: selectedRoom.id,
          startMouseX: wx,
          startMouseY: wy,
          origW: selectedRoom.width,
          origD: selectedRoom.depth,
        };
        return;
      }
      if (Math.hypot(wx - rightX, wy - midY) < handleSizeM * 1.3) {
        dragRef.current = {
          mode: 'resize-e',
          roomId: selectedRoom.id,
          startMouseX: wx,
          startMouseY: wy,
          origW: selectedRoom.width,
          origD: selectedRoom.depth,
        };
        return;
      }
      if (Math.hypot(wx - midX, wy - bottomY) < handleSizeM * 1.3) {
        dragRef.current = {
          mode: 'resize-s',
          roomId: selectedRoom.id,
          startMouseX: wx,
          startMouseY: wy,
          origW: selectedRoom.width,
          origD: selectedRoom.depth,
        };
        return;
      }
    }

    // Check opening click
    const opHit = findOpeningAt(wx, wy);
    if (opHit) {
      setSelectedOpeningId(opHit.id);
      setSelectedRoomId(opHit.roomId);
      return;
    }

    // Check room click (topmost first)
    for (let i = rooms.length - 1; i >= 0; i--) {
      const r = rooms[i];
      if (wx >= r.x && wx <= r.x + r.width && wy >= r.y && wy <= r.y + r.depth) {
        setSelectedRoomId(r.id);
        setSelectedOpeningId(null);
        dragRef.current = {
          mode: 'move',
          roomId: r.id,
          startMouseX: wx,
          startMouseY: wy,
          origX: r.x,
          origY: r.y,
        };
        return;
      }
    }

    // Empty space -> pan
    setSelectedRoomId(null);
    setSelectedOpeningId(null);
    dragRef.current = {
      mode: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origOffsetX: pan.x,
      origOffsetY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);

    if (tool !== 'select') {
      setHoverOpeningPreview(findWallHit(wx, wy, tool));
    } else if (hoverOpeningPreview) {
      setHoverOpeningPreview(null);
    }

    const drag = dragRef.current;
    if (!drag) {
      if (guideMode && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;

        const opHit = findOpeningAt(wx, wy);
        if (opHit) {
          const gKey =
            opHit.kind === 'window'
              ? 'fenetre'
              : opHit.kind === 'bay_window'
              ? 'baie_vitree'
              : opHit.kind === 'exterior_door'
              ? 'porte_ext'
              : 'porte_int';
          const entry = ARCHITECT_GLOSSARY[gKey];
          const extraAllege =
            opHit.kind === 'window' || opHit.kind === 'bay_window'
              ? ` · Allège ${opHit.sillHeight.toFixed(2)} m`
              : '';
          setCanvasTooltip({
            x: localX,
            y: localY,
            title: entry.title,
            detail:
              opHit.kind === 'window'
                ? `${entry.summary} Ici, l’allège mesure ${opHit.sillHeight.toFixed(2)} m depuis le sol.`
                : entry.summary,
            metric: `${OPENING_DEFAULTS[opHit.kind].label} · ${opHit.width.toFixed(2)}×${opHit.height.toFixed(2)} m${extraAllege} (-${(opHit.width * opHit.height).toFixed(2)} m² mur)`,
            tip: entry.impact,
          });
          return;
        }

        const wallHit = findWallSegmentAt(wx, wy);
        if (wallHit) {
          const entry =
            ARCHITECT_GLOSSARY[wallHit.isExterior ? 'mur_porteur' : 'cloison'];
          setCanvasTooltip({
            x: localX,
            y: localY,
            title: entry.title,
            detail: entry.summary,
            metric: `Longueur : ${wallHit.length.toFixed(2)} ml · ${wallHit.isExterior ? 'Façade extérieure' : 'Séparation intérieure'}`,
            tip: entry.impact,
          });
          return;
        }

        // Check if hovering over a room
        let hoveredRoom: RoomBlock | null = null;
        for (let i = rooms.length - 1; i >= 0; i--) {
          const r = rooms[i];
          if (wx >= r.x && wx <= r.x + r.width && wy >= r.y && wy <= r.y + r.depth) {
            hoveredRoom = r;
            break;
          }
        }
        if (hoveredRoom) {
          const rm = metrics.roomMetrics.find((m) => m.roomId === hoveredRoom!.id);
          setCanvasTooltip({
            x: localX,
            y: localY,
            title: `${hoveredRoom.name} (Bloc magnétique)`,
            detail:
              'Glissez cette pièce pour l’aimanter bord à bord contre une autre pièce, ou tirez les poignées bleues pour modifier ses cotes.',
            metric: `${(hoveredRoom.width * hoveredRoom.depth).toFixed(1)} m² · HSP ${hoveredRoom.height.toFixed(2)} m${rm && rm.heatingWatts > 0 ? ` · ${rm.heatingWatts} W (${rm.heatingBtu.toLocaleString('fr-FR')} BTU)` : ''}`,
            tip: rm
              ? `Plinthes estimées : ${rm.skirtingLength.toFixed(1)} ml · Murs nets à peindre : ${rm.netPaintableWallArea.toFixed(1)} m²`
              : '',
          });
          return;
        }

        setCanvasTooltip(null);
      } else if (canvasTooltip) {
        setCanvasTooltip(null);
      }
      return;
    }

    if (canvasTooltip) setCanvasTooltip(null);

    if (drag.mode === 'pan') {
      setPan({
        x: drag.origOffsetX + (e.clientX - drag.startClientX),
        y: drag.origOffsetY + (e.clientY - drag.startClientY),
      });
      return;
    }

    if (drag.mode === 'move') {
      const r = rooms.find((rm) => rm.id === drag.roomId);
      if (!r) return;
      const rawX = drag.origX + (wx - drag.startMouseX);
      const rawY = drag.origY + (wy - drag.startMouseY);
      const snapped = applyMagneticSnap(r.id, rawX, rawY, r.width, r.depth);
      setSnapGuides(snapped.guides);
      onChangeRooms(
        rooms.map((rm) =>
          rm.id === r.id ? { ...rm, x: snapped.x, y: snapped.y } : rm
        )
      );
      return;
    }

    // Resize modes
    const r = rooms.find((rm) => rm.id === drag.roomId);
    if (!r) return;
    const dx = wx - drag.startMouseX;
    const dy = wy - drag.startMouseY;
    const newW =
      drag.mode === 'resize-e' || drag.mode === 'resize-se'
        ? Math.max(1.0, Math.round(roundStep(drag.origW + dx, snapStep) * 100) / 100)
        : r.width;
    const newD =
      drag.mode === 'resize-s' || drag.mode === 'resize-se'
        ? Math.max(1.0, Math.round(roundStep(drag.origD + dy, snapStep) * 100) / 100)
        : r.depth;

    onChangeRooms(
      rooms.map((rm) =>
        rm.id === r.id ? { ...rm, width: newW, depth: newD } : rm
      )
    );
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setSnapGuides([]);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = clamp(Math.round(zoom * factor), 20, 100);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const wx = (mx - pan.x) / zoom;
    const wy = (my - pan.y) / zoom;
    setZoom(nextZoom);
    setPan({ x: mx - wx * nextZoom, y: my - wy * nextZoom });
  };

  // Render Canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, rect.width, rect.height);

    // Draw minor & major architectural grid
    const startWorldX = Math.floor(-pan.x / zoom) - 1;
    const endWorldX = Math.ceil((rect.width - pan.x) / zoom) + 1;
    const startWorldY = Math.floor(-pan.y / zoom) - 1;
    const endWorldY = Math.ceil((rect.height - pan.y) / zoom) + 1;

    if (zoom >= 30) {
      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1;
      for (let gx = startWorldX; gx <= endWorldX; gx += 0.5) {
        const px = pan.x + gx * zoom;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, rect.height);
        ctx.stroke();
      }
      for (let gy = startWorldY; gy <= endWorldY; gy += 0.5) {
        const py = pan.y + gy * zoom;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(rect.width, py);
        ctx.stroke();
      }
    }

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let gx = startWorldX; gx <= endWorldX; gx += 1) {
      const px = pan.x + gx * zoom;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, rect.height);
      ctx.stroke();
    }
    for (let gy = startWorldY; gy <= endWorldY; gy += 1) {
      const py = pan.y + gy * zoom;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(rect.width, py);
      ctx.stroke();
    }

    // Draw rooms
    for (const r of rooms) {
      const rx = pan.x + r.x * zoom;
      const ry = pan.y + r.y * zoom;
      const rw = r.width * zoom;
      const rd = r.depth * zoom;
      const cat = ROOM_CATALOG_MAP[r.type];
      const isSelected = r.id === selectedRoomId;

      ctx.fillStyle = cat ? cat.fillHex : '#FFFFFF';
      ctx.fillRect(rx, ry, rw, rd);

      if (isSelected) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
        ctx.fillRect(rx, ry, rw, rd);
      }

      // Room subtle boundary
      ctx.strokeStyle = isSelected ? '#2563EB' : '#CBD5E1';
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.strokeRect(rx, ry, rw, rd);
    }

    // Draw deduplicated architectural walls
    for (const seg of metrics.wallSegments) {
      ctx.beginPath();
      ctx.moveTo(pan.x + seg.x1 * zoom, pan.y + seg.y1 * zoom);
      ctx.lineTo(pan.x + seg.x2 * zoom, pan.y + seg.y2 * zoom);
      ctx.strokeStyle = seg.isExterior ? '#0F172A' : '#475569';
      ctx.lineWidth = seg.isExterior ? Math.max(5, zoom * 0.16) : Math.max(2.5, zoom * 0.08);
      ctx.lineCap = 'square';
      ctx.stroke();
    }

    // Draw openings (windows, bay windows, doors)
    const drawOpening = (
      op: {
        id?: string;
        roomId: string;
        edge: WallEdge;
        offset: number;
        kind: OpeningKind;
        width: number;
      },
      isPreview = false
    ) => {
      const r = rooms.find((rm) => rm.id === op.roomId);
      if (!r) return;

      const isSelected = op.id && op.id === selectedOpeningId;
      let ox = pan.x + r.x * zoom;
      let oy = pan.y + r.y * zoom;
      const len = op.width * zoom;
      const off = op.offset * zoom;

      if (op.edge === 'top') ox += off;
      else if (op.edge === 'bottom') {
        ox += off;
        oy += r.depth * zoom;
      } else if (op.edge === 'left') oy += off;
      else {
        ox += r.width * zoom;
        oy += off;
      }

      const isHoriz = op.edge === 'top' || op.edge === 'bottom';
      ctx.save();
      ctx.globalAlpha = isPreview ? 0.65 : 1;

      // Clear wall line behind opening
      ctx.fillStyle = '#FFFFFF';
      if (isHoriz) ctx.fillRect(ox, oy - 5, len, 10);
      else ctx.fillRect(ox - 5, oy, 10, len);

      if (op.kind === 'window' || op.kind === 'bay_window') {
        ctx.strokeStyle = isSelected ? '#DC2626' : '#2563EB';
        ctx.lineWidth = op.kind === 'bay_window' ? 3 : 2;
        if (isHoriz) {
          ctx.strokeRect(ox, oy - 3.5, len, 7);
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + len, oy);
          ctx.stroke();
        } else {
          ctx.strokeRect(ox - 3.5, oy, 7, len);
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox, oy + len);
          ctx.stroke();
        }
      } else {
        // Door symbol with architectural swing arc
        ctx.strokeStyle = isSelected ? '#DC2626' : '#0F172A';
        ctx.lineWidth = 2;
        const arcR = Math.min(len, 42);
        ctx.beginPath();
        if (op.edge === 'top') {
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox, oy + arcR);
          ctx.arc(ox, oy, arcR, Math.PI / 2, 0, true);
        } else if (op.edge === 'bottom') {
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox, oy - arcR);
          ctx.arc(ox, oy, arcR, -Math.PI / 2, 0, false);
        } else if (op.edge === 'left') {
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + arcR, oy);
          ctx.arc(ox, oy, arcR, 0, Math.PI / 2, false);
        } else {
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox - arcR, oy);
          ctx.arc(ox, oy, arcR, Math.PI, Math.PI / 2, true);
        }
        ctx.stroke();

        // Threshold tick for exterior door
        if (op.kind === 'exterior_door') {
          ctx.fillStyle = '#0F172A';
          if (isHoriz) ctx.fillRect(ox, oy - 2, len, 4);
          else ctx.fillRect(ox - 2, oy, 4, len);
        }
      }
      ctx.restore();
    };

    for (const op of openings) {
      drawOpening(op, false);
    }
    if (hoverOpeningPreview) {
      drawOpening(hoverOpeningPreview, true);
    }

    // Room Labels & Thermal BTU
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      const rm = metrics.roomMetrics[i];
      const cx = pan.x + (r.x + r.width / 2) * zoom;
      const cy = pan.y + (r.y + r.depth / 2) * zoom;
      const rw = r.width * zoom;

      if (rw < 48) continue;

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.fillText(r.name, cx, cy - 8, rw - 10);

      ctx.fillStyle = '#475569';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(`${(r.width * r.depth).toFixed(1)} m²`, cx, cy + 8, rw - 10);

      if (rw >= 90 && rm && rm.heatingWatts > 0) {
        ctx.fillStyle = '#64748B';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(`${r.width.toFixed(2)}×${r.depth.toFixed(2)}m · ${rm.heatingWatts}W`, cx, cy + 23, rw - 10);
      }
    }

    // Selected room resize handles & live dimension cotation
    if (selectedRoom) {
      const rx = pan.x + selectedRoom.x * zoom;
      const ry = pan.y + selectedRoom.y * zoom;
      const rw = selectedRoom.width * zoom;
      const rd = selectedRoom.depth * zoom;

      const handles = [
        { x: rx + rw, y: ry + rd / 2 },
        { x: rx + rw / 2, y: ry + rd },
        { x: rx + rw, y: ry + rd },
      ];
      for (const h of handles) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(h.x - 5, h.y - 5, 10, 10);
        ctx.fill();
        ctx.stroke();
      }

      // Live cotations on top & left of selected room
      ctx.fillStyle = '#2563EB';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${selectedRoom.width.toFixed(2)} m`, rx + rw / 2, ry - 10);
      ctx.save();
      ctx.translate(rx - 12, ry + rd / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(`${selectedRoom.depth.toFixed(2)} m`, 0, 0);
      ctx.restore();
    }

    // Magnetic snap guides
    for (const g of snapGuides) {
      ctx.save();
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      if (g.axis === 'x') {
        const px = pan.x + g.coord * zoom;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, rect.height);
      } else {
        const py = pan.y + g.coord * zoom;
        ctx.moveTo(0, py);
        ctx.lineTo(rect.width, py);
      }
      ctx.stroke();
      ctx.restore();
    }
  }, [
    rooms,
    openings,
    metrics,
    zoom,
    pan,
    selectedRoomId,
    selectedOpeningId,
    selectedRoom,
    snapGuides,
    hoverOpeningPreview,
    containerSize,
  ]);

  // Handle drag-and-drop from the magnetic block palette onto canvas
  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const roomType = e.dataTransfer.getData('application/batiplan-room') as RoomType;
    if (!roomType || !ROOM_CATALOG_MAP[roomType]) return;
    const worldPos = screenToWorld(e.clientX, e.clientY);
    addRoomBlock(roomType, worldPos);
  };

  const updateSelectedRoom = (patch: Partial<RoomBlock>) => {
    if (!selectedRoom) return;
    onChangeRooms(
      rooms.map((r) => (r.id === selectedRoom.id ? { ...r, ...patch } : r))
    );
  };

  const deleteSelectedRoom = () => {
    if (!selectedRoom) return;
    onChangeRooms(rooms.filter((r) => r.id !== selectedRoom.id));
    onChangeOpenings(openings.filter((o) => o.roomId !== selectedRoom.id));
    setSelectedRoomId(null);
  };

  const updateSelectedOpening = (patch: Partial<Opening>) => {
    if (!selectedOpening) return;
    onChangeOpenings(
      openings.map((o) => (o.id === selectedOpening.id ? { ...o, ...patch } : o))
    );
  };

  const deleteSelectedOpening = () => {
    if (!selectedOpening) return;
    onChangeOpenings(openings.filter((o) => o.id !== selectedOpening.id));
    setSelectedOpeningId(null);
  };

  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-11.5rem)] lg:min-h-[600px] border border-slate-200 bg-white rounded-lg overflow-hidden">
      {/* Left Palette: Pièces Magnétiques */}
      <aside className="order-2 lg:order-1 w-full lg:w-64 border-t lg:border-t-0 lg:border-r border-slate-200 bg-slate-50/70 flex flex-col shrink-0 max-h-80 lg:max-h-none">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Pièces magnétiques</h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {rooms.length} blocs
          </span>
        </div>

        <div className="p-3 overflow-y-auto space-y-1.5 flex-1">
          <p className="text-xs text-slate-500 pb-1">
            Glissez sur le plan ou cliquez pour assembler bord à bord.
          </p>
          {ROOM_CATALOG.map((item) => (
            <button
              key={item.type}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/batiplan-room', item.type);
              }}
              onClick={() => addRoomBlock(item.type)}
              className="w-full flex items-center justify-between px-3 py-2 text-left bg-white border border-slate-200 rounded-md hover:border-blue-400 hover:bg-blue-50/40 transition-colors cursor-grab active:cursor-grabbing group"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-900 truncate">
                  {item.label}
                </div>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {item.defaultWidth.toFixed(1)}×{item.defaultDepth.toFixed(1)} m · {item.defaultArea} m²
                </div>
              </div>
              <Plus className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0 ml-2" />
            </button>
          ))}
        </div>

        <div className="p-3 border-t border-slate-200 bg-white space-y-1.5">
          <div className="text-xs font-medium text-slate-700">Modèles rapides</div>
          <div className="grid grid-cols-1 gap-1">
            {PLAN_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  onLoadTemplate(tpl.id);
                  requestAnimationFrame(() => centerView());
                }}
                className="px-2.5 py-1.5 text-xs text-left text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors truncate"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Center Canvas Workspace */}
      <div className="order-1 lg:order-2 flex-1 flex flex-col min-w-0">
        {/* Workspace Toolbar */}
        <div className="px-3 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setTool('select')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tool === 'select'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              Sélectionner
            </button>
            <button
              type="button"
              onClick={() => setTool('window')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tool === 'window'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <RectangleHorizontal className="w-3.5 h-3.5" />
              + Fenêtre
            </button>
            <button
              type="button"
              onClick={() => setTool('bay_window')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tool === 'bay_window'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              + Baie vitrée
            </button>
            <button
              type="button"
              onClick={() => setTool('exterior_door')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tool === 'exterior_door'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <DoorOpen className="w-3.5 h-3.5" />
              + Porte ext.
            </button>
            <button
              type="button"
              onClick={() => setTool('interior_door')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tool === 'interior_door'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <DoorOpen className="w-3.5 h-3.5" />
              + Porte int.
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setGuideMode((g) => !g);
                setCanvasTooltip(null);
              }}
              aria-pressed={guideMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                guideMode
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title="Afficher les info-bulles pédagogiques au survol du plan 2D"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Guide novice
            </button>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSnapStep((s) => (s === 0.25 ? 0.1 : 0.25))}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-slate-600 border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                title="Pas d'aimantation"
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                Pas {snapStep.toFixed(2)}m
              </button>
              <InfoTooltip termKey="pas_aimantation" />
            </div>
            <div className="flex items-center border border-slate-200 rounded overflow-hidden">
              <button
                type="button"
                onClick={() => setZoom((z) => clamp(z - 6, 20, 100))}
                className="p-1.5 text-slate-600 hover:bg-slate-50"
                aria-label="Dézoomer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={centerView}
                className="px-2 py-1 text-xs font-mono text-slate-700 hover:bg-slate-50 border-x border-slate-200"
              >
                Centrer
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => clamp(z + 6, 20, 100))}
                className="p-1.5 text-slate-600 hover:bg-slate-50"
                aria-label="Zoomer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Canvas Container */}
        <div
          ref={containerRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleCanvasDrop}
          className="relative flex-1 min-h-[460px] lg:min-h-0 overflow-hidden bg-slate-50"
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => {
              setCanvasTooltip(null);
              setHoverOpeningPreview(null);
            }}
            onWheel={handleWheel}
            className={`w-full h-full block touch-none ${
              tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
            }`}
          />

          {/* Interactive 2D Canvas Info-Bulle on Hover */}
          {guideMode && canvasTooltip && containerRef.current && (
            <div
              role="status"
              className="pointer-events-none absolute z-20 w-72 bg-white/95 border border-slate-200 rounded-lg shadow-md p-3 text-left space-y-1.5"
              style={{
                left: `${Math.min(
                  Math.max(12, canvasTooltip.x + 16),
                  Math.max(12, containerRef.current.clientWidth - 300)
                )}px`,
                top: `${Math.min(
                  Math.max(12, canvasTooltip.y + 16),
                  Math.max(12, containerRef.current.clientHeight - 175)
                )}px`,
              }}
            >
              <div className="text-xs font-semibold text-slate-900">
                {canvasTooltip.title}
              </div>
              <div className="text-[11px] font-mono text-blue-700 tabular-nums">
                {canvasTooltip.metric}
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {canvasTooltip.detail}
              </p>
              {canvasTooltip.tip && (
                <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-1 leading-snug">
                  {canvasTooltip.tip}
                </p>
              )}
            </div>
          )}

          {/* Compass & Helper overlay */}
          <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5 bg-white/95 border border-slate-200 px-2.5 py-1 rounded text-xs font-mono text-slate-700">
            <Compass className="w-3.5 h-3.5 text-blue-600" />
            <span>Nord ↑</span>
          </div>

          {/* Interactive Novice Glossary Quick Bar on 2D Plan */}
          {guideMode && tool === 'select' && (
            <div className="absolute bottom-3 left-3 bg-white/95 border border-slate-200 rounded-md px-3 py-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="font-medium text-slate-800">Lexique rapide :</span>
              <InfoTooltip termKey="allege" triggerLabel="Allège" />
              <span aria-hidden="true">·</span>
              <InfoTooltip termKey="mur_porteur" triggerLabel="Mur porteur" />
              <span aria-hidden="true">·</span>
              <InfoTooltip termKey="cloison" triggerLabel="Cloison" />
              <span aria-hidden="true">·</span>
              <InfoTooltip termKey="porte_int" triggerLabel="Débattement" />
              <span aria-hidden="true">·</span>
              <InfoTooltip termKey="murs_nets" triggerLabel="Murs nets" />
            </div>
          )}

          {rooms.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="max-w-sm text-center bg-white/95 border border-slate-200 rounded-lg p-6">
                <h3 className="text-sm font-semibold text-slate-900">
                  Plan vierge prêt à dessiner
                </h3>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Cliquez ou glissez une pièce magnétique depuis la colonne de gauche, ou importez un croquis via le Scanner IA.
                </p>
              </div>
            </div>
          )}

          {tool !== 'select' && (
            <div className="pointer-events-none absolute bottom-3 left-3 bg-slate-900 text-white text-xs px-3 py-1.5 rounded">
              Cliquez sur un mur pour poser : {OPENING_DEFAULTS[tool].label}
            </div>
          )}
        </div>
      </div>

      {/* Right Inspector: Selected Room or Opening */}
      <aside className="order-3 w-full lg:w-72 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white flex flex-col shrink-0 overflow-y-auto">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            {selectedOpening
              ? 'Propriétés ouverture'
              : selectedRoom
              ? 'Propriétés de la pièce'
              : 'Inspecteur du plan'}
          </h2>
        </div>

        <div className="p-4 space-y-4 text-xs">
          {selectedOpening ? (
            <>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Type</label>
                <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded font-medium text-slate-900">
                  {OPENING_DEFAULTS[selectedOpening.kind].label}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Largeur (m)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.6"
                    max="6"
                    value={selectedOpening.width}
                    onChange={(e) =>
                      updateSelectedOpening({
                        width: Math.max(0.6, Number(e.target.value) || 0.8),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Hauteur (m)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.5"
                    max="2.6"
                    value={selectedOpening.height}
                    onChange={(e) =>
                      updateSelectedOpening({
                        height: Math.max(0.5, Number(e.target.value) || 1.2),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="font-medium text-slate-700">
                    Hauteur d’allège (m)
                  </label>
                  <InfoTooltip
                    termKey="allege"
                    triggerLabel="Qu’est-ce qu’une allège ?"
                  />
                </div>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1.8"
                  value={selectedOpening.sillHeight}
                  onChange={(e) =>
                    updateSelectedOpening({
                      sillHeight: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                />
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-slate-600">
                <span className="inline-flex items-center gap-1">
                  Surface déduite des murs
                  <InfoTooltip termKey="murs_nets" />
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {(selectedOpening.width * selectedOpening.height).toFixed(2)} m²
                </span>
              </div>
              <button
                type="button"
                onClick={deleteSelectedOpening}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Supprimer l’ouverture
              </button>
            </>
          ) : selectedRoom ? (
            <>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Nom de la pièce
                </label>
                <input
                  type="text"
                  value={selectedRoom.name}
                  onChange={(e) => updateSelectedRoom({ name: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded text-slate-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Larg. (m)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="1"
                    max="20"
                    value={selectedRoom.width}
                    onChange={(e) =>
                      updateSelectedRoom({
                        width: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Prof. (m)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="1"
                    max="20"
                    value={selectedRoom.depth}
                    onChange={(e) =>
                      updateSelectedRoom({
                        depth: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 font-medium text-slate-700 mb-1">
                    <span>HSP (m)</span>
                    <InfoTooltip termKey="hsp" />
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="2.1"
                    max="4.5"
                    value={selectedRoom.height}
                    onChange={(e) =>
                      updateSelectedRoom({
                        height: clamp(Number(e.target.value) || 2.5, 2.1, 4.5),
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Sol
                  </label>
                  <select
                    value={selectedRoom.floorFinish}
                    onChange={(e) =>
                      updateSelectedRoom({
                        floorFinish: e.target.value as FloorFinish,
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                  >
                    <option value="parquet">Parquet chêne</option>
                    <option value="carrelage">Carrelage grès</option>
                    <option value="beton_cire">Béton ciré</option>
                    <option value="stratifies">Stratifié</option>
                    <option value="dalle_brute">Dalle brute</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Murs
                  </label>
                  <select
                    value={selectedRoom.wallFinish}
                    onChange={(e) =>
                      updateSelectedRoom({
                        wallFinish: e.target.value as WallFinish,
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                  >
                    <option value="peinture_mate">Peinture mate</option>
                    <option value="peinture_satinee">Peinture satinée</option>
                    <option value="faience">Faïence / Carrelage</option>
                    <option value="enduit_decoratif">Enduit décoratif</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700">
                    Exposition solaire (calcul BTU)
                  </label>
                  <InfoTooltip termKey="exposition_btu" />
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['S', 'E', 'W', 'N'] as Orientation[]).map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      onClick={() => updateSelectedRoom({ orientation: ori })}
                      className={`py-1.5 text-xs font-mono border rounded transition-colors ${
                        selectedRoom.orientation === ori
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {ori === 'W' ? 'O' : ori}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const rm = metrics.roomMetrics.find((m) => m.roomId === selectedRoom.id);
                if (!rm) return null;
                return (
                  <div className="pt-3 border-t border-slate-200 space-y-1.5 text-slate-600">
                    <div className="flex justify-between">
                      <span>Surface au sol</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {rm.area.toFixed(2)} m²
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="inline-flex items-center gap-1">
                        Plinthes (hors portes)
                        <InfoTooltip termKey="plinthes" />
                      </span>
                      <span className="font-mono text-slate-900 tabular-nums">
                        {rm.skirtingLength.toFixed(2)} ml
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="inline-flex items-center gap-1">
                        Murs bruts / Déductions
                        <InfoTooltip termKey="murs_nets" />
                      </span>
                      <span className="font-mono text-slate-900 tabular-nums">
                        {rm.grossWallArea.toFixed(1)} / -{rm.deductedOpeningsArea.toFixed(1)} m²
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Murs nets à peindre</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {rm.netPaintableWallArea.toFixed(1)} m²
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Besoin chauffage</span>
                      <span className="font-mono text-slate-900 tabular-nums">
                        {rm.heatingWatts} W · {rm.heatingBtu.toLocaleString('fr-FR')} BTU
                      </span>
                    </div>
                  </div>
                );
              })()}

              <button
                type="button"
                onClick={deleteSelectedRoom}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Supprimer la pièce
              </button>
            </>
          ) : (
            <div className="text-slate-500 space-y-2 leading-relaxed">
              <p>
                Cliquez sur une pièce ou une ouverture du plan pour ajuster ses cotes, matériaux ou orientation.
              </p>
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="inline-flex items-center gap-1">
                    Murs extérieurs nets
                    <InfoTooltip termKey="mur_porteur" />
                  </span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {metrics.netExteriorWallArea.toFixed(1)} m²
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="inline-flex items-center gap-1">
                    Cloisons intérieures
                    <InfoTooltip termKey="cloison" />
                  </span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {metrics.interiorPartitionLength.toFixed(1)} ml
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="inline-flex items-center gap-1">
                    Ouvertures déduites
                    <InfoTooltip termKey="murs_nets" />
                  </span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    -{metrics.totalDeductedOpeningsArea.toFixed(1)} m²
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
