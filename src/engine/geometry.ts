import type {
  Opening,
  PlanGeometryMetrics,
  ProjectSpecs,
  RoomBlock,
  RoomMetrics,
  WallSegment,
} from '../types/plan';

interface RawEdge {
  axis: 'h' | 'v';
  coord: number; // y for 'h', x for 'v'
  start: number;
  end: number;
  roomId: string;
}

const EPS = 0.05;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Splits overlapping horizontal/vertical room edges into exact non-duplicated
 * exterior walls vs shared interior partitions.
 */
function computeWallSegments(enclosedRooms: RoomBlock[]): WallSegment[] {
  const rawEdges: RawEdge[] = [];
  for (const r of enclosedRooms) {
    rawEdges.push({ axis: 'h', coord: round2(r.y), start: round2(r.x), end: round2(r.x + r.width), roomId: r.id });
    rawEdges.push({
      axis: 'h',
      coord: round2(r.y + r.depth),
      start: round2(r.x),
      end: round2(r.x + r.width),
      roomId: r.id,
    });
    rawEdges.push({ axis: 'v', coord: round2(r.x), start: round2(r.y), end: round2(r.y + r.depth), roomId: r.id });
    rawEdges.push({
      axis: 'v',
      coord: round2(r.x + r.width),
      start: round2(r.y),
      end: round2(r.y + r.depth),
      roomId: r.id,
    });
  }

  const segments: WallSegment[] = [];

  for (const axis of ['h', 'v'] as const) {
    const axisEdges = rawEdges.filter((e) => e.axis === axis);
    // Group edges with close coord
    const groups: RawEdge[][] = [];
    for (const edge of axisEdges) {
      let placed = false;
      for (const grp of groups) {
        if (Math.abs(grp[0].coord - edge.coord) <= EPS) {
          grp.push(edge);
          placed = true;
          break;
        }
      }
      if (!placed) groups.push([edge]);
    }

    for (const grp of groups) {
      const avgCoord = grp.reduce((s, e) => s + e.coord, 0) / grp.length;
      const ptsSet = new Set<number>();
      for (const e of grp) {
        ptsSet.add(e.start);
        ptsSet.add(e.end);
      }
      const pts = Array.from(ptsSet).sort((a, b) => a - b);

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (b - a <= 0.04) continue;
        const mid = (a + b) / 2;
        const coveringRooms = Array.from(
          new Set(
            grp.filter((e) => e.start <= mid + 0.01 && e.end >= mid - 0.01).map((e) => e.roomId)
          )
        );
        if (coveringRooms.length === 0) continue;

        const isExterior = coveringRooms.length === 1;
        if (axis === 'h') {
          segments.push({
            x1: a,
            y1: avgCoord,
            x2: b,
            y2: avgCoord,
            length: round2(b - a),
            isExterior,
            roomIds: coveringRooms,
          });
        } else {
          segments.push({
            x1: avgCoord,
            y1: a,
            x2: avgCoord,
            y2: b,
            length: round2(b - a),
            isExterior,
            roomIds: coveringRooms,
          });
        }
      }
    }
  }

  return segments;
}

export function computePlanMetrics(
  rooms: RoomBlock[],
  openings: Opening[],
  specs: ProjectSpecs
): PlanGeometryMetrics {
  const enclosedRooms = rooms.filter((r) => r.type !== 'terrace');
  const habitableRooms = rooms.filter((r) => r.type !== 'garage' && r.type !== 'terrace');
  const garageRooms = rooms.filter((r) => r.type === 'garage');
  const terraceRooms = rooms.filter((r) => r.type === 'terrace');

  const wallSegments = computeWallSegments(enclosedRooms);
  const exteriorSegments = wallSegments.filter((s) => s.isExterior);
  const interiorSegments = wallSegments.filter((s) => !s.isExterior);

  const exteriorPerimeter = round2(exteriorSegments.reduce((s, seg) => s + seg.length, 0));
  const interiorPartitionLength = round2(interiorSegments.reduce((s, seg) => s + seg.length, 0));

  const avgHeight =
    enclosedRooms.length > 0
      ? enclosedRooms.reduce((s, r) => s + r.height, 0) / enclosedRooms.length
      : 2.5;

  let totalGlazedArea = 0;
  let totalDoorArea = 0;
  let windowsCount = 0;
  let bayWindowsCount = 0;
  let exteriorDoorsCount = 0;
  let interiorDoorsCount = 0;

  for (const op of openings) {
    const area = op.width * op.height;
    if (op.kind === 'window') {
      windowsCount++;
      totalGlazedArea += area;
    } else if (op.kind === 'bay_window') {
      bayWindowsCount++;
      totalGlazedArea += area;
    } else if (op.kind === 'exterior_door') {
      exteriorDoorsCount++;
      totalDoorArea += area;
    } else if (op.kind === 'interior_door') {
      interiorDoorsCount++;
      totalDoorArea += area;
    }
  }

  totalGlazedArea = round2(totalGlazedArea);
  totalDoorArea = round2(totalDoorArea);

  const exteriorDoorArea = openings
    .filter((o) => o.kind === 'exterior_door')
    .reduce((s, o) => s + o.width * o.height, 0);
  const interiorDoorArea = openings
    .filter((o) => o.kind === 'interior_door')
    .reduce((s, o) => s + o.width * o.height, 0);

  const grossExteriorWallArea = round2(exteriorPerimeter * avgHeight);
  const netExteriorWallArea = round2(
    Math.max(0, grossExteriorWallArea - totalGlazedArea - exteriorDoorArea)
  );
  const grossInteriorWallArea = round2(interiorPartitionLength * avgHeight);

  // Per-room calculations
  const orientationFactor: Record<string, number> = {
    N: 1.15,
    E: 1.05,
    W: 1.05,
    S: 0.92,
  };
  const structureThermalBase =
    specs.structureMaterial === 'ossature_bois'
      ? 32
      : specs.structureMaterial === 'brique_monomur'
      ? 35
      : 38; // W/m3 RE2020 calibrated

  let totalSkirtingLength = 0;
  let netPaintableWallArea = 0;
  let totalHeatingWatts = 0;
  let totalSockets = 0;
  let totalLightPoints = 0;

  const roomMetrics: RoomMetrics[] = rooms.map((room) => {
    const area = round2(room.width * room.depth);
    const perimeter = round2(2 * (room.width + room.depth));
    const roomOpenings = openings.filter((o) => o.roomId === room.id);

    const doorWidthsSum = roomOpenings
      .filter((o) => o.kind === 'exterior_door' || o.kind === 'interior_door' || o.kind === 'bay_window')
      .reduce((s, o) => s + o.width, 0);

    const skirtingLength =
      room.type === 'terrace' || room.type === 'garage'
        ? 0
        : round2(Math.max(0, perimeter - doorWidthsSum));

    const grossWallArea = room.type === 'terrace' ? 0 : round2(perimeter * room.height);
    const roomGlazedArea = round2(
      roomOpenings
        .filter((o) => o.kind === 'window' || o.kind === 'bay_window')
        .reduce((s, o) => s + o.width * o.height, 0)
    );
    const roomOpeningsArea = round2(
      roomOpenings.reduce((s, o) => s + o.width * o.height, 0)
    );

    const netRoomWallArea =
      room.type === 'terrace' ? 0 : round2(Math.max(0, grossWallArea - roomOpeningsArea));

    // Thermal sizing (Watts & BTU/h)
    let heatingWatts = 0;
    if (room.type !== 'garage' && room.type !== 'terrace') {
      const volume = area * room.height;
      const glazingLoss = roomGlazedArea * 45;
      const base = volume * structureThermalBase * (orientationFactor[room.orientation] || 1);
      const bathroomBoost = room.type === 'bathroom' ? 1.22 : 1.0;
      heatingWatts = Math.round((base + glazingLoss) * bathroomBoost);
    }
    const heatingBtu = Math.round(heatingWatts * 3.41214);
    const radiatorsCount =
      heatingWatts === 0 ? 0 : Math.max(1, Math.ceil(heatingWatts / 1500));

    // Electrical sizing by room type (NF C 15-100 inspired)
    let socketsCount = 3;
    let lightPointsCount = 1;
    if (room.type === 'living') {
      socketsCount = Math.max(5, Math.ceil(area / 4));
      lightPointsCount = area > 22 ? 2 : 1;
    } else if (room.type === 'kitchen') {
      socketsCount = 6;
      lightPointsCount = 2;
    } else if (room.type === 'bedroom' || room.type === 'office') {
      socketsCount = 4;
      lightPointsCount = 1;
    } else if (room.type === 'bathroom') {
      socketsCount = 2;
      lightPointsCount = 2;
    } else if (room.type === 'wc' || room.type === 'hallway') {
      socketsCount = 1;
      lightPointsCount = 1;
    } else if (room.type === 'garage') {
      socketsCount = 2;
      lightPointsCount = 1;
    } else if (room.type === 'terrace') {
      socketsCount = 1;
      lightPointsCount = 1;
    }

    totalSkirtingLength += skirtingLength;
    netPaintableWallArea += netRoomWallArea;
    totalHeatingWatts += heatingWatts;
    totalSockets += socketsCount;
    totalLightPoints += lightPointsCount;

    return {
      roomId: room.id,
      name: room.name,
      type: room.type,
      area,
      perimeter,
      ceilingArea: area,
      skirtingLength,
      grossWallArea,
      deductedOpeningsArea: roomOpeningsArea,
      netPaintableWallArea: netRoomWallArea,
      glazedArea: roomGlazedArea,
      heatingWatts,
      heatingBtu,
      radiatorsCount,
      socketsCount,
      lightPointsCount,
    };
  });

  // Also deduct interior doors from both sides if not already attached to both rooms
  const totalDeductedOpeningsArea = round2(totalGlazedArea + exteriorDoorArea + interiorDoorArea);
  netPaintableWallArea = round2(
    Math.max(0, netPaintableWallArea - interiorDoorArea * 0.5)
  );

  const habitableArea = round2(
    habitableRooms.reduce((s, r) => s + r.width * r.depth, 0)
  );
  const garageArea = round2(garageRooms.reduce((s, r) => s + r.width * r.depth, 0));
  const terraceArea = round2(terraceRooms.reduce((s, r) => s + r.width * r.depth, 0));
  const totalFootprintArea = round2(habitableArea + garageArea);
  const ceilingArea = habitableArea;

  const requiredRe2020GlazingArea = round2(habitableArea / 6);
  const glazingRatio = habitableArea > 0 ? totalGlazedArea / habitableArea : 0;
  const isRe2020Compliant =
    habitableArea === 0 || totalGlazedArea >= requiredRe2020GlazingArea - 0.01;
  const glazingDeficitArea = round2(Math.max(0, requiredRe2020GlazingArea - totalGlazedArea));

  // Bounding box
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rooms) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.depth);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 14;
    maxY = 12;
  }

  return {
    habitableArea,
    garageArea,
    terraceArea,
    totalFootprintArea,
    ceilingArea,
    exteriorPerimeter,
    interiorPartitionLength,
    grossExteriorWallArea,
    netExteriorWallArea,
    grossInteriorWallArea,
    netPaintableWallArea,
    totalGlazedArea,
    totalDoorArea,
    totalDeductedOpeningsArea,
    totalSkirtingLength: round2(totalSkirtingLength),
    requiredRe2020GlazingArea,
    glazingRatio,
    isRe2020Compliant,
    glazingDeficitArea,
    totalHeatingWatts,
    totalHeatingBtu: Math.round(totalHeatingWatts * 3.41214),
    totalSockets,
    totalLightPoints,
    windowsCount,
    bayWindowsCount,
    exteriorDoorsCount,
    interiorDoorsCount,
    roomMetrics,
    wallSegments,
    boundingBox: {
      minX,
      minY,
      maxX,
      maxY,
      width: round2(maxX - minX),
      depth: round2(maxY - minY),
    },
  };
}
