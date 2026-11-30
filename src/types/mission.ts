export type VehicleType = "copter" | "plane" | "vtol";

export type MavFrame = 0 | 3 | 10; // 0 = GlobalMsl, 3 = GlobalRelativeAlt, 10 = GlobalTerrainAlt

export type MgrsPrecision = 3 | 4 | 5; // 3 = 6-digit (100m), 4 = 8-digit (10m), 5 = 10-digit (1m)

export interface MgrsPoint {
  lat: number;
  lon: number;
  mgrs: string;
  compactMgrs: string;
  precision: number;
  resolutionMeters: number;
  gzd: string;
  square100k: string;
}

export interface ParsedTargetLine {
  lineNumber: number;
  raw: string;
  valid: boolean;
  error: string | null;
  mgrs: string | null;
  precision: number | null;
  resolutionMeters: number | null;
  lat: number | null;
  lon: number | null;
  alt: number | null;
  label: string | null;
}

export interface LandingZone {
  id: string;
  name: string;
  mgrs: string;
  lat: number;
  lon: number;
  elevationMsl: number | null;
  isDefault: boolean;
}

export interface Waypoint {
  id: string;
  seq: number;
  current: number;
  frame: MavFrame;
  command: number;
  param1: number;
  param2: number;
  param3: number;
  param4: number;
  lat: number;
  lon: number;
  mgrs: string;
  alt: number;
  autocontinue: number;
  lzLocked: boolean;
}

export interface Mission {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  vehicleType: VehicleType;
  boundLzId: string | null;
  lzAutoSnap: boolean;
  waypoints: Waypoint[];
  defaultAlt: number;
  defaultFrame: MavFrame;
  cruiseSpeedMs: number;
}

export type GeofenceKind = "inclusionPolygon" | "exclusionPolygon" | "inclusionCircle" | "exclusionCircle";

export interface GeofenceVertex {
  lat: number;
  lon: number;
  mgrs: string;
}

export interface Geofence {
  id: string;
  name: string;
  kind: GeofenceKind;
  vertices: GeofenceVertex[];
  radiusM: number | null;
  maxAltM: number | null;
}

export interface RallyPoint {
  id: string;
  name: string;
  mgrs: string;
  lat: number;
  lon: number;
  alt: number;
  frame: MavFrame;
}

export type MavCommandCategory = "nav" | "condition" | "do" | "fence" | "rally";

export interface MavCommandDef {
  id: number;
  name: string;
  shortName: string;
  category: MavCommandCategory;
  description: string;
  hasLocation: boolean;
  param1Label: string | null;
  param2Label: string | null;
  param3Label: string | null;
  param4Label: string | null;
}

export interface LegStat {
  fromSeq: number;
  toSeq: number;
  distanceM: number;
  bearingDeg: number;
}

export interface MissionStats {
  totalDistanceM: number;
  estimatedFlightTimeS: number;
  waypointCount: number;
  locationalCount: number;
  legs: LegStat[];
}

export type BulkTargetAction = "waypoint" | "splineWaypoint" | "loiterTime" | "loiterTurns" | "digicam";

export type BulkMgrsMode = "singleRoute" | "separateMissions";

export interface BulkMgrsMissionRequest {
  lines: ParsedTargetLine[];
  mode: BulkMgrsMode;
  lz: LandingZone | null;
  vehicleType: VehicleType;
  cruiseAlt: number;
  cruiseFrame: MavFrame;
  takeoffAlt: number;
  targetAction: BulkTargetAction;
  targetParam1: number;
  targetParam3: number;
  autoInsertTakeoffLand: boolean;
  precision: MgrsPrecision;
  baseName: string;
  colors: string[];
}

export type SurveyEntryCorner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

export interface SurveyGridRequest {
  polygon: [number, number][]; // [lat, lon]
  altitudeM: number;
  frame: MavFrame;
  laneAngleDeg: number;
  frontlapPct: number;
  sidelapPct: number;
  sensorWidthMm: number;
  sensorHeightMm: number;
  focalLengthMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
  overshootM: number;
  crosshatch: boolean;
  entryCorner: SurveyEntryCorner;
  insertCameraTriggers: boolean;
  speedMs: number;
}

export interface SurveyGridResult {
  waypoints: Waypoint[];
  transects: [[number, number], [number, number]][];
  areaM2: number;
  totalDistanceM: number;
  estimatedPhotos: number;
  gsdCmPerPx: number;
  laneSpacingM: number;
  triggerDistanceM: number;
}

export interface ElevationSample {
  distanceM: number;
  lat: number;
  lon: number;
  mgrs: string;
  terrainMsl: number;
  flightMsl: number;
  aglM: number;
  slopeDeg: number;
  warning: boolean;
}

export interface WaypointElevationMarker {
  seq: number;
  command: number;
  mgrs: string;
  distanceM: number;
  terrainMsl: number;
  flightMsl: number;
  aglM: number;
  warning: boolean;
}

export interface ElevationProfile {
  samples: ElevationSample[];
  waypointMarkers: WaypointElevationMarker[];
  minTerrainMsl: number;
  maxTerrainMsl: number;
  minAglM: number;
  maxFlightMsl: number;
  totalDistanceM: number;
  terrainAvailable: boolean;
  minAglWarningM: number;
}

export interface CacheStats {
  esriTileCount: number;
  demTileCount: number;
  totalTileCount: number;
  dbSizeBytes: number;
  dbPath: string;
  localHgtDir: string | null;
}

export interface ExportResult {
  missionId: string;
  missionName: string;
  filePath: string;
  waypointCount: number;
}

export interface GeoMeasurement {
  totalDistanceM: number;
  segmentDistancesM: number[];
  bearingsDeg: number[];
  areaM2: number | null;
}

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: {
      type: string;
      coordinates: unknown;
    };
    properties: Record<string, unknown>;
  }>;
}

