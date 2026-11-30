import { invoke } from "@tauri-apps/api/core";
import type {
  BulkMgrsMissionRequest,
  CacheStats,
  ElevationProfile,
  ExportResult,
  GeoJsonFeatureCollection,
  GeoMeasurement,
  LandingZone,
  MavCommandDef,
  MgrsPoint,
  MgrsPrecision,
  Mission,
  MissionStats,
  ParsedTargetLine,
  SurveyGridRequest,
  SurveyGridResult,
  VehicleType,
  Waypoint,
} from "../types/mission";

export const api = {
  // Geo / MGRS
  latlonToMgrs: (lat: number, lon: number, precision: MgrsPrecision = 5) =>
    invoke<string>("latlon_to_mgrs", { lat, lon, precision }),

  mgrsToLatlon: (input: string) =>
    invoke<MgrsPoint>("mgrs_to_latlon", { input }),

  parseMgrsTargets: (text: string) =>
    invoke<ParsedTargetLine[]>("parse_mgrs_targets", { text }),

  getMgrsGrid: (minLat: number, minLon: number, maxLat: number, maxLon: number, zoom: number) =>
    invoke<GeoJsonFeatureCollection>("get_mgrs_grid", { minLat, minLon, maxLat, maxLon, zoom }),

  measureGeodesic: (points: [number, number][], closed = false) =>
    invoke<GeoMeasurement>("measure_geodesic", { points, closed }),

  // Mission & WPL
  getMavCommands: () => invoke<MavCommandDef[]>("get_mav_commands"),

  importWaypointsFiles: (paths: string[], precision: MgrsPrecision = 5) =>
    invoke<Mission[]>("import_waypoints_files", { paths, precision }),

  parseWaypointsText: (content: string, name: string, color: string, precision: MgrsPrecision = 5) =>
    invoke<Mission>("parse_waypoints_text", { content, name, color, precision }),

  serializeWaypointsText: (mission: Mission) =>
    invoke<string>("serialize_waypoints_text", { mission }),

  exportMissionFile: (mission: Mission, path: string) =>
    invoke<ExportResult>("export_mission_file", { mission, path }),

  exportMissionsBulk: (missions: Mission[], outputDir: string) =>
    invoke<ExportResult[]>("export_missions_bulk", { missions, outputDir }),

  syncMissionLz: (mission: Mission, lz: LandingZone, precision: MgrsPrecision = 5) =>
    invoke<Mission>("sync_mission_lz", { mission, lz, precision }),

  computeMissionStats: (mission: Mission) =>
    invoke<MissionStats>("compute_mission_stats", { mission }),

  // Auto WP
  generateSurveyGrid: (request: SurveyGridRequest, precision: MgrsPrecision = 5) =>
    invoke<SurveyGridResult>("generate_survey_grid", { request, precision }),

  generateBulkMgrsMissions: (request: BulkMgrsMissionRequest) =>
    invoke<Mission[]>("generate_bulk_mgrs_missions", { request }),

  generateLandingApproach: (
    lz: LandingZone,
    headingDeg: number,
    approachDistM: number,
    approachAltM: number,
    vehicleType: VehicleType,
    precision: MgrsPrecision = 5
  ) =>
    invoke<Waypoint[]>("generate_landing_approach", {
      lz,
      headingDeg,
      approachDistM,
      approachAltM,
      vehicleType,
      precision,
    }),

  sampleSplinePath: (waypoints: Waypoint[]) =>
    invoke<[number, number][]>("sample_spline_path", { waypoints }),

  // Elevation & Cache
  sampleElevation: (lat: number, lon: number) =>
    invoke<number | null>("sample_elevation", { lat, lon }),

  computeElevationProfile: (
    mission: Mission,
    homeGroundMsl: number | null,
    minAglWarningM = 30,
    precision: MgrsPrecision = 5
  ) =>
    invoke<ElevationProfile>("compute_elevation_profile", {
      mission,
      homeGroundMsl,
      minAglWarningM,
      precision,
    }),

  setLocalHgtDir: (dir: string | null) =>
    invoke<void>("set_local_hgt_dir", { dir }),

  getCacheStats: () => invoke<CacheStats>("get_cache_stats"),

  clearTileCache: () => invoke<void>("clear_tile_cache"),

  fetchEsriTile: (style: string, z: number, y: number, x: number) =>
    invoke<ArrayBuffer>("fetch_esri_tile", { style, z, y, x }),
};
