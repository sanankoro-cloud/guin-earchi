export type RoomType =
  | 'living'
  | 'kitchen'
  | 'bedroom'
  | 'bathroom'
  | 'wc'
  | 'hallway'
  | 'office'
  | 'garage'
  | 'terrace';

export type WallEdge = 'top' | 'bottom' | 'left' | 'right';

export type OpeningKind =
  | 'window'
  | 'bay_window'
  | 'exterior_door'
  | 'interior_door';

export type FloorFinish =
  | 'carrelage'
  | 'parquet'
  | 'beton_cire'
  | 'stratifies'
  | 'dalle_brute';

export type WallFinish =
  | 'peinture_mate'
  | 'peinture_satinee'
  | 'faience'
  | 'enduit_decoratif';

export type Orientation = 'N' | 'S' | 'E' | 'W';

export type QualityTier = 'economique' | 'standard' | 'haut_de_gamme';

export type StructureMaterial = 'parpaing' | 'brique_monomur' | 'ossature_bois';

export type RoofType = 'tuiles_2pans' | 'toit_plat_epdm' | 'ardoise';

export type VmcType = 'simple_flux' | 'double_flux';

export type HeatingType =
  | 'pac_air_eau'
  | 'radiateurs_electriques'
  | 'plancher_chauffant';

export interface RoomBlock {
  id: string;
  type: RoomType;
  name: string;
  x: number; // meters
  y: number; // meters
  width: number; // meters
  depth: number; // meters
  height: number; // meters
  floorFinish: FloorFinish;
  wallFinish: WallFinish;
  orientation: Orientation;
}

export interface Opening {
  id: string;
  roomId: string;
  edge: WallEdge;
  offset: number; // meters along the edge
  kind: OpeningKind;
  width: number; // meters
  height: number; // meters
  sillHeight: number; // meters (allège)
}

export interface ProjectSpecs {
  projectName: string;
  structureMaterial: StructureMaterial;
  roofType: RoofType;
  qualityTier: QualityTier;
  vmcType: VmcType;
  heatingType: HeatingType;
  tvaRate: 0.1 | 0.2;
  includeG2Study: boolean;
  includeViabilisation: boolean;
  includeDommagesOuvrage: boolean;
  contingencyRate: number; // 0.10 to 0.15
}

export interface RoomMetrics {
  roomId: string;
  name: string;
  type: RoomType;
  area: number;
  perimeter: number;
  ceilingArea: number;
  skirtingLength: number;
  grossWallArea: number;
  deductedOpeningsArea: number;
  netPaintableWallArea: number;
  glazedArea: number;
  heatingWatts: number;
  heatingBtu: number;
  radiatorsCount: number;
  socketsCount: number;
  lightPointsCount: number;
}

export interface WallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  isExterior: boolean;
  roomIds: string[];
}

export interface PlanGeometryMetrics {
  habitableArea: number;
  garageArea: number;
  terraceArea: number;
  totalFootprintArea: number;
  ceilingArea: number;
  exteriorPerimeter: number;
  interiorPartitionLength: number;
  grossExteriorWallArea: number;
  netExteriorWallArea: number;
  grossInteriorWallArea: number;
  netPaintableWallArea: number;
  totalGlazedArea: number;
  totalDoorArea: number;
  totalDeductedOpeningsArea: number;
  totalSkirtingLength: number;
  requiredRe2020GlazingArea: number;
  glazingRatio: number;
  isRe2020Compliant: boolean;
  glazingDeficitArea: number;
  totalHeatingWatts: number;
  totalHeatingBtu: number;
  totalSockets: number;
  totalLightPoints: number;
  windowsCount: number;
  bayWindowsCount: number;
  exteriorDoorsCount: number;
  interiorDoorsCount: number;
  roomMetrics: RoomMetrics[];
  wallSegments: WallSegment[];
  boundingBox: { minX: number; minY: number; maxX: number; maxY: number; width: number; depth: number };
}

export type BoqLotId = 'gros_oeuvre' | 'second_oeuvre' | 'finitions_annexes';

export interface BoqLineItem {
  id: string;
  code: string;
  lotId: BoqLotId;
  lotLabel: string;
  trade: string;
  designation: string;
  unit: string;
  quantity: number;
  unitMaterialCost: number;
  laborHours: number;
  hourlyRate: number;
  materialTotal: number;
  laborTotal: number;
  totalHT: number;
  totalTTC: number;
  materialsNote: string;
}

export interface BoqSummary {
  items: BoqLineItem[];
  lots: {
    id: BoqLotId;
    label: string;
    totalHT: number;
    totalTTC: number;
    shareOfWorksPercent: number;
    costPerSqmHT: number;
    laborHours: number;
  }[];
  worksTotalHT: number;
  adminTotalHT: number;
  contingencyHT: number;
  grandTotalHT: number;
  grandTotalTTC: number;
  costPerHabitableSqmHT: number;
  costPerHabitableSqmTTC: number;
  totalLaborHours: number;
  grossWorksPerSqmHT: number;
  secondOeuvrePerSqmHT: number;
}
