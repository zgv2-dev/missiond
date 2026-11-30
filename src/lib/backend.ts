import { open, save } from "@tauri-apps/plugin-dialog";
import { api } from "./tauri";
import {
  latlonToMgrsFast,
  mgrsToLatlonFast,
  NIGHT_OPS_PALETTE,
  parseMgrsTargetsFast,
} from "./mgrsFast";
import { commandHasLocation, MAV_COMMANDS } from "./mavCommands";
import type {
  BulkMgrsMissionRequest,
  CacheStats,
  ElevationProfile,
  ExportResult,
  GeoJsonFeatureCollection,
  LandingZone,
  MavCommandDef,
  MavFrame,
  MgrsPoint,
  MgrsPrecision,
  Mission,
  ParsedTargetLine,
  SurveyGridRequest,
  SurveyGridResult,
  VehicleType,
  Waypoint,
} from "../types/mission";

export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type BasemapStyle = "imagery" | "topo" | "street";

export function esriTileUrlTemplate(style: BasemapStyle | "hybrid"): string {
  if (isTauri()) {
    return `missiond-tile://localhost/esri/${style}/{z}/{y}/{x}`;
  }
  switch (style) {
    case "imagery":
      return "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
    case "hybrid":
      return "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
    case "topo":
      return "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}";
    case "street":
      return "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
  }
}

export const backend = {
  async getMavCommands(): Promise<MavCommandDef[]> {
    if (isTauri()) {
      try {
        return await api.getMavCommands();
      } catch {
        return MAV_COMMANDS;
      }
    }
    return MAV_COMMANDS;
  },

  async mgrsToLatlon(input: string): Promise<MgrsPoint> {
    if (isTauri()) {
      return api.mgrsToLatlon(input);
    }
    return mgrsToLatlonFast(input);
  },

  async latlonToMgrs(lat: number, lon: number, precision: MgrsPrecision): Promise<string> {
    if (isTauri()) {
      return api.latlonToMgrs(lat, lon, precision);
    }
    return latlonToMgrsFast(lat, lon, precision);
  },

  async parseMgrsTargets(text: string): Promise<ParsedTargetLine[]> {
    if (isTauri()) {
      return api.parseMgrsTargets(text);
    }
    return parseMgrsTargetsFast(text);
  },

  async getMgrsGrid(
    minLat: number,
    minLon: number,
    maxLat: number,
    maxLon: number,
    zoom: number
  ): Promise<GeoJsonFeatureCollection> {
    if (isTauri()) {
      return api.getMgrsGrid(minLat, minLon, maxLat, maxLon, zoom);
    }
    return { type: "FeatureCollection", features: [] };
  },

  async openAndImportWaypoints(precision: MgrsPrecision): Promise<Mission[]> {
    if (isTauri()) {
      const selected = await open({
        multiple: true,
        filters: [{ name: "ArduPilot Waypoints", extensions: ["waypoints", "txt"] }],
      });
      if (!selected) return [];
      const paths = Array.isArray(selected) ? selected : [selected];
      if (paths.length === 0) return [];
      return api.importWaypointsFiles(paths, precision);
    }

    // Browser fallback file picker
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.accept = ".waypoints,.txt";
      input.onchange = async () => {
        const files = Array.from(input.files || []);
        const out: Mission[] = [];
        for (let i = 0; i < files.length; i++) {
          const text = await files[i].text();
          const name = files[i].name.replace(/\.(waypoints|txt)$/i, "");
          out.push(parseWplFallback(text, name, NIGHT_OPS_PALETTE[i % NIGHT_OPS_PALETTE.length], precision));
        }
        resolve(out);
      };
      input.click();
    });
  },

  async exportSingleMission(mission: Mission): Promise<ExportResult | null> {
    const cleanName = mission.name.replace(/[^a-zA-Z0-9_-]+/g, "_") || "mission";
    if (isTauri()) {
      const target = await save({
        defaultPath: `${cleanName}.waypoints`,
        filters: [{ name: "ArduPilot Waypoints", extensions: ["waypoints"] }],
      });
      if (!target) return null;
      return api.exportMissionFile(mission, target);
    }

    const content = serializeWplFallback(mission);
    triggerBrowserDownload(`${cleanName}.waypoints`, content);
    return {
      missionId: mission.id,
      missionName: mission.name,
      filePath: `${cleanName}.waypoints`,
      waypointCount: mission.waypoints.length,
    };
  },

  async exportMissionsBulk(missions: Mission[]): Promise<ExportResult[]> {
    if (missions.length === 0) return [];
    if (isTauri()) {
      const dir = await open({ directory: true, multiple: false });
      if (!dir || Array.isArray(dir)) return [];
      return api.exportMissionsBulk(missions, dir);
    }

    const results: ExportResult[] = [];
    missions.forEach((m) => {
      const cleanName = m.name.replace(/[^a-zA-Z0-9_-]+/g, "_") || "mission";
      triggerBrowserDownload(`${cleanName}.waypoints`, serializeWplFallback(m));
      results.push({
        missionId: m.id,
        missionName: m.name,
        filePath: `${cleanName}.waypoints`,
        waypointCount: m.waypoints.length,
      });
    });
    return results;
  },

  async generateBulkMgrsMissions(request: BulkMgrsMissionRequest): Promise<Mission[]> {
    if (isTauri()) {
      return api.generateBulkMgrsMissions(request);
    }
    throw new Error("Tauri backend unavailable");
  },

  async generateSurveyGrid(
    request: SurveyGridRequest,
    precision: MgrsPrecision
  ): Promise<SurveyGridResult> {
    if (isTauri()) {
      return api.generateSurveyGrid(request, precision);
    }
    throw new Error("Tauri backend unavailable");
  },

  async generateLandingApproach(
    lz: LandingZone,
    headingDeg: number,
    approachDistM: number,
    approachAltM: number,
    vehicleType: VehicleType,
    precision: MgrsPrecision
  ): Promise<Waypoint[]> {
    if (isTauri()) {
      return api.generateLandingApproach(
        lz,
        headingDeg,
        approachDistM,
        approachAltM,
        vehicleType,
        precision
      );
    }
    return [];
  },

  async sampleElevation(lat: number, lon: number): Promise<number | null> {
    if (isTauri()) {
      try {
        return await api.sampleElevation(lat, lon);
      } catch {
        return null;
      }
    }
    return null;
  },

  async computeElevationProfile(
    mission: Mission,
    homeGroundMsl: number | null,
    minAglWarningM: number,
    precision: MgrsPrecision
  ): Promise<ElevationProfile> {
    if (isTauri()) {
      return api.computeElevationProfile(mission, homeGroundMsl, minAglWarningM, precision);
    }
    return {
      samples: [],
      waypointMarkers: [],
      minTerrainMsl: 0,
      maxTerrainMsl: 0,
      minAglM: 0,
      maxFlightMsl: 0,
      totalDistanceM: 0,
      terrainAvailable: false,
      minAglWarningM,
    };
  },

  async pickLocalHgtDir(): Promise<string | null> {
    if (!isTauri()) return null;
    const dir = await open({ directory: true, multiple: false });
    if (!dir || Array.isArray(dir)) return null;
    await api.setLocalHgtDir(dir);
    return dir;
  },

  async clearLocalHgtDir(): Promise<void> {
    if (isTauri()) {
      await api.setLocalHgtDir(null);
    }
  },

  async getCacheStats(): Promise<CacheStats> {
    if (isTauri()) {
      return api.getCacheStats();
    }
    return {
      esriTileCount: 0,
      demTileCount: 0,
      totalTileCount: 0,
      dbSizeBytes: 0,
      dbPath: "browser-dev",
      localHgtDir: null,
    };
  },

  async clearTileCache(): Promise<void> {
    if (isTauri()) {
      await api.clearTileCache();
    }
  },
};

function triggerBrowserDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function serializeWplFallback(mission: Mission): string {
  let out = "QGC WPL 110\n";
  mission.waypoints.forEach((wp, idx) => {
    out += `${idx}\t${idx === 0 ? 1 : 0}\t${wp.frame}\t${wp.command}\t${wp.param1.toFixed(6)}\t${wp.param2.toFixed(6)}\t${wp.param3.toFixed(6)}\t${wp.param4.toFixed(6)}\t${wp.lat.toFixed(8)}\t${wp.lon.toFixed(8)}\t${wp.alt.toFixed(6)}\t${wp.autocontinue}\n`;
  });
  return out;
}

function parseWplFallback(
  content: string,
  name: string,
  color: string,
  precision: MgrsPrecision
): Mission {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (!lines[0]?.startsWith("QGC WPL")) {
    throw new Error("Invalid QGC WPL header");
  }
  const waypoints: Waypoint[] = [];
  let vehicle: VehicleType = "copter";
  lines.slice(1).forEach((line, idx) => {
    const c = line.split(/\s+/);
    if (c.length < 12) return;
    const command = Number(c[3]);
    if (command === 84 || command === 85 || command === 3000) vehicle = "vtol";
    else if (command === 189 && vehicle === "copter") vehicle = "plane";
    const lat = Number(c[8]);
    const lon = Number(c[9]);
    const frameRaw = Number(c[2]);
    const frame: MavFrame = frameRaw === 0 || frameRaw === 5 ? 0 : frameRaw === 10 || frameRaw === 11 ? 10 : 3;
    const hasLoc = (idx === 0 || commandHasLocation(command)) && (Math.abs(lat) > 1e-6 || Math.abs(lon) > 1e-6);
    waypoints.push({
      id: crypto.randomUUID(),
      seq: idx,
      current: idx === 0 ? 1 : 0,
      frame,
      command,
      param1: Number(c[4]),
      param2: Number(c[5]),
      param3: Number(c[6]),
      param4: Number(c[7]),
      lat,
      lon,
      mgrs: hasLoc ? latlonToMgrsFast(lat, lon, precision) : "—",
      alt: Number(c[10]),
      autocontinue: Number(c[11]) || 1,
      lzLocked: false,
    });
  });
  return {
    id: crypto.randomUUID(),
    name,
    color,
    visible: true,
    vehicleType: vehicle,
    boundLzId: null,
    lzAutoSnap: false,
    waypoints,
    defaultAlt: 100,
    defaultFrame: 3,
    cruiseSpeedMs: vehicle === "copter" ? 12 : 20,
  };
}
