import { create } from "zustand";
import { backend } from "../lib/backend";
import {
  commandHasLocation,
  isLandCmd,
  isTakeoffCmd,
  MAV_COMMANDS,
} from "../lib/mavCommands";
import {
  latlonToMgrsFast,
  mgrsToLatlonFast,
  NIGHT_OPS_PALETTE,
} from "../lib/mgrsFast";
import type {
  ElevationProfile,
  ElevationSample,
  Geofence,
  GeofenceKind,
  LandingZone,
  MavCommandDef,
  MavFrame,
  MgrsPrecision,
  Mission,
  RallyPoint,
  SurveyGridRequest,
  SurveyGridResult,
  VehicleType,
  Waypoint,
} from "../types/mission";
import type { BasemapStyle } from "../lib/backend";

export type MapTool =
  | "select"
  | "wp"
  | "spline"
  | "insert"
  | "survey"
  | "fence"
  | "rally"
  | "lz"
  | "measure";

export interface LayerVisibility {
  mgrsGrid: boolean;
  geofence: boolean;
  rally: boolean;
  survey: boolean;
  hybridLabels: boolean;
}

interface WorkspaceSnapshot {
  lzs: LandingZone[];
  activeLzId: string | null;
  missions: Mission[];
  activeMissionId: string | null;
  geofences: Geofence[];
  rallyPoints: RallyPoint[];
}

export interface FlyToTarget {
  lat: number;
  lon: number;
  zoom?: number;
  bounds?: [[number, number], [number, number]];
  nonce: number;
}

interface MissionStore {
  // Core domain state
  lzs: LandingZone[];
  activeLzId: string | null;
  missions: Mission[];
  activeMissionId: string | null;
  selectedWaypointId: string | null;
  geofences: Geofence[];
  rallyPoints: RallyPoint[];

  // Tool / transient geometry
  tool: MapTool;
  surveyPolygon: [number, number][];
  surveyPreview: SurveyGridResult | null;
  fenceDraft: [number, number][];
  fenceDraftKind: GeofenceKind;
  measurePoints: [number, number][];

  // Elevation & terrain
  elevationProfile: ElevationProfile | null;
  elevationLoading: boolean;
  minAglWarningM: number;
  hoveredTrackFraction: number | null;
  hoveredTrackSample: ElevationSample | null;

  // View & display settings
  basemap: BasemapStyle;
  mapDimPct: number;
  precision: MgrsPrecision;
  layers: LayerVisibility;
  mavCommands: MavCommandDef[];

  // UI chrome state
  bulkMgrsOpen: boolean;
  autoWpOpen: boolean;
  cacheModalOpen: boolean;
  bottomDockHeight: number;
  splitPct: number;
  toast: string | null;
  flyToTarget: FlyToTarget | null;

  // History
  past: WorkspaceSnapshot[];
  future: WorkspaceSnapshot[];

  // Actions
  init: () => Promise<void>;
  setToast: (msg: string | null) => void;
  setTool: (tool: MapTool) => void;
  setBasemap: (basemap: BasemapStyle) => void;
  setMapDimPct: (pct: number) => void;
  setPrecision: (precision: MgrsPrecision) => void;
  toggleLayer: (key: keyof LayerVisibility) => void;
  setBulkMgrsOpen: (open: boolean) => void;
  setAutoWpOpen: (open: boolean) => void;
  setCacheModalOpen: (open: boolean) => void;
  setBottomDockHeight: (h: number) => void;
  setSplitPct: (pct: number) => void;
  setMinAglWarningM: (m: number) => void;
  setHoveredTrack: (fraction: number | null, sample: ElevationSample | null) => void;
  flyTo: (lat: number, lon: number, zoom?: number) => void;
  fitBounds: (bounds: [[number, number], [number, number]]) => void;

  // Undo/Redo
  undo: () => void;
  redo: () => void;

  // LZ management
  setActiveLz: (id: string) => void;
  addLz: (lat: number, lon: number, name?: string) => string;
  addLzFromMgrs: (name: string, mgrsInput: string) => Promise<boolean>;
  renameLz: (id: string, name: string) => void;
  updateLzCoords: (id: string, lat: number, lon: number) => void;
  updateLzFromMgrs: (id: string, mgrsInput: string) => Promise<boolean>;
  deleteLz: (id: string) => void;

  // Mission management
  createMission: (vehicle?: VehicleType) => void;
  setActiveMission: (id: string) => void;
  selectWaypoint: (id: string | null) => void;
  toggleMissionVisibility: (id: string) => void;
  renameMission: (id: string, name: string) => void;
  recolorMission: (id: string, color: string) => void;
  setMissionVehicle: (id: string, vehicle: VehicleType) => void;
  bindMissionToLz: (missionId: string, lzId: string | null) => void;
  toggleMissionLzAutoSnap: (missionId: string) => void;
  duplicateMission: (id: string) => void;
  deleteMission: (id: string) => void;
  fitMissionBounds: (id: string) => void;

  // Import / Export
  importWaypoints: () => Promise<void>;
  exportMission: (id: string) => Promise<void>;
  exportBulkMissions: () => Promise<void>;
  addGeneratedMissions: (newMissions: Mission[]) => void;

  // Waypoint editing
  addWaypointAt: (lat: number, lon: number, command?: number) => void;
  insertWaypointOnLeg: (legAfterSeq: number, lat: number, lon: number) => void;
  updateWaypoint: (missionId: string, wpId: string, patch: Partial<Waypoint>) => void;
  updateWaypointCoords: (missionId: string, wpId: string, lat: number, lon: number) => void;
  updateWaypointFromMgrs: (missionId: string, wpId: string, mgrsInput: string) => Promise<boolean>;
  moveWaypointOrder: (missionId: string, wpId: string, dir: -1 | 1) => void;
  insertWaypointBelow: (missionId: string, wpId: string) => void;
  deleteWaypoint: (missionId: string, wpId: string) => void;
  reverseActiveMission: () => void;
  clearActiveMissionWaypoints: () => void;
  syncActiveMissionToLz: () => void;
  bulkUpdateActiveMission: (opts: {
    alt?: number;
    frame?: MavFrame;
    speedMs?: number;
    convertSpline?: "toSpline" | "toWaypoint";
  }) => void;

  // Survey / Approach / Fence / Rally / Measure
  addSurveyVertex: (lat: number, lon: number) => void;
  clearSurveyPolygon: () => void;
  setSurveyPreview: (res: SurveyGridResult | null) => void;
  previewSurveyGrid: (req: SurveyGridRequest) => Promise<SurveyGridResult | null>;
  applySurveyGrid: (res: SurveyGridResult, asNewMission: boolean) => void;
  applyLandingApproach: (headingDeg: number, distM: number, altM: number) => Promise<void>;

  setFenceDraftKind: (kind: GeofenceKind) => void;
  addFenceVertex: (lat: number, lon: number) => void;
  finishFenceDraft: (radiusM?: number, maxAltM?: number) => void;
  clearFenceDraft: () => void;
  deleteGeofence: (id: string) => void;

  addRallyPoint: (lat: number, lon: number) => void;
  deleteRallyPoint: (id: string) => void;

  addMeasurePoint: (lat: number, lon: number) => void;
  clearMeasurePoints: () => void;

  refreshElevationProfile: () => Promise<void>;
}

const MAX_HISTORY = 50;

function makeWp(
  seq: number,
  command: number,
  frame: MavFrame,
  lat: number,
  lon: number,
  alt: number,
  precision: MgrsPrecision,
  lzLocked = false,
  p1 = 0,
  p2 = 0,
  p3 = 0,
  p4 = 0
): Waypoint {
  const hasLoc = seq === 0 || commandHasLocation(command);
  return {
    id: crypto.randomUUID(),
    seq,
    current: seq === 0 ? 1 : 0,
    frame,
    command,
    param1: p1,
    param2: p2,
    param3: p3,
    param4: p4,
    lat,
    lon,
    mgrs: hasLoc ? latlonToMgrsFast(lat, lon, precision) : "—",
    alt,
    autocontinue: 1,
    lzLocked,
  };
}

function reindexWaypoints(wps: Waypoint[]): Waypoint[] {
  return wps.map((w, idx) => ({
    ...w,
    seq: idx,
    current: idx === 0 ? 1 : 0,
  }));
}

export function getMissionInsertionBounds(waypoints: Waypoint[]): {
  minIdx: number;
  maxIdx: number;
} {
  let takeoffIdx = -1;
  for (let i = 1; i < waypoints.length; i++) {
    if (isTakeoffCmd(waypoints[i].command)) {
      takeoffIdx = i;
      break;
    }
  }
  const minIdx = takeoffIdx >= 0 ? takeoffIdx + 1 : Math.min(1, waypoints.length);

  let landIdx = -1;
  for (let i = minIdx; i < waypoints.length; i++) {
    const cmd = waypoints[i].command;
    if (isLandCmd(cmd) || cmd === 20 || cmd === 189) {
      landIdx = i;
      break;
    }
  }
  const maxIdx = landIdx >= 0 ? landIdx : waypoints.length;
  return { minIdx, maxIdx: Math.max(minIdx, maxIdx) };
}

function applyLzSnapToMission(
  mission: Mission,
  lz: LandingZone,
  precision: MgrsPrecision
): Mission {
  if (!mission.lzAutoSnap) return mission;
  const canonical = latlonToMgrsFast(lz.lat, lz.lon, precision);
  const waypoints = mission.waypoints.map((w, idx) => {
    const isHome = idx === 0;
    const snap = isHome || isTakeoffCmd(w.command) || isLandCmd(w.command);
    if (!snap) return w;
    return {
      ...w,
      lat: lz.lat,
      lon: lz.lon,
      mgrs: canonical,
      lzLocked: true,
      alt: isHome && lz.elevationMsl !== null ? lz.elevationMsl : w.alt,
      frame: isHome ? (0 as MavFrame) : w.frame,
    };
  });
  return { ...mission, boundLzId: lz.id, waypoints };
}

function createStarterState(): {
  lzs: LandingZone[];
  missions: Mission[];
} {
  // Lush green countryside (Wiltshire, UK)
  const lzLat = 51.45;
  const lzLon = -1.78;
  const lzId = "lz-alpha";
  const lz: LandingZone = {
    id: lzId,
    name: "LZ ALPHA",
    mgrs: latlonToMgrsFast(lzLat, lzLon, 5),
    lat: lzLat,
    lon: lzLon,
    elevationMsl: 142,
    isDefault: true,
  };

  const mission: Mission = {
    id: "mission-1",
    name: "Sortie-01",
    color: NIGHT_OPS_PALETTE[0],
    visible: true,
    vehicleType: "vtol",
    boundLzId: lzId,
    lzAutoSnap: true,
    defaultAlt: 100,
    defaultFrame: 10,
    cruiseSpeedMs: 20,
    waypoints: [
      makeWp(0, 16, 0, lzLat, lzLon, 142, 5, true),
      makeWp(1, 84, 3, lzLat, lzLon, 50, 5, true),
      makeWp(2, 16, 10, 51.462, -1.762, 110, 5, false),
      makeWp(3, 19, 10, 51.466, -1.739, 110, 5, false, 30, 0, 80, 0),
      makeWp(4, 16, 10, 51.454, -1.744, 100, 5, false),
      makeWp(5, 85, 3, lzLat, lzLon, 0, 5, true),
    ],
  };

  return { lzs: [lz], missions: [mission] };
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let elevTimer: ReturnType<typeof setTimeout> | null = null;

const starter = createStarterState();

export const useMissionStore = create<MissionStore>((set, get) => {
  const pushHistory = () => {
    const s = get();
    const snap: WorkspaceSnapshot = {
      lzs: structuredClone(s.lzs),
      activeLzId: s.activeLzId,
      missions: structuredClone(s.missions),
      activeMissionId: s.activeMissionId,
      geofences: structuredClone(s.geofences),
      rallyPoints: structuredClone(s.rallyPoints),
    };
    set({
      past: [...s.past.slice(-(MAX_HISTORY - 1)), snap],
      future: [],
    });
  };

  const scheduleElevationRefresh = () => {
    if (elevTimer) clearTimeout(elevTimer);
    elevTimer = setTimeout(() => {
      void get().refreshElevationProfile();
    }, 160);
  };

  return {
    lzs: starter.lzs,
    activeLzId: starter.lzs[0].id,
    missions: starter.missions,
    activeMissionId: starter.missions[0].id,
    selectedWaypointId: null,
    geofences: [],
    rallyPoints: [],

    tool: "select",
    surveyPolygon: [],
    surveyPreview: null,
    fenceDraft: [],
    fenceDraftKind: "inclusionPolygon",
    measurePoints: [],

    elevationProfile: null,
    elevationLoading: false,
    minAglWarningM: 30,
    hoveredTrackFraction: null,
    hoveredTrackSample: null,

    basemap: "imagery",
    mapDimPct: 78,
    precision: 5,
    layers: {
      mgrsGrid: true,
      geofence: true,
      rally: true,
      survey: true,
      hybridLabels: false,
    },
    mavCommands: MAV_COMMANDS,

    bulkMgrsOpen: false,
    autoWpOpen: false,
    cacheModalOpen: false,
    bottomDockHeight: 240,
    splitPct: 58,
    toast: null,
    flyToTarget: null,

    past: [],
    future: [],

    init: async () => {
      const cmds = await backend.getMavCommands();
      set({ mavCommands: cmds });
      const activeLz = get().lzs[0];
      if (activeLz) {
        const elev = await backend.sampleElevation(activeLz.lat, activeLz.lon);
        if (elev !== null) {
          set((state) => ({
            lzs: state.lzs.map((l) =>
              l.id === activeLz.id ? { ...l, elevationMsl: Math.round(elev) } : l
            ),
          }));
        }
      }
      void get().refreshElevationProfile();
    },

    setToast: (msg) => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toast: msg });
      if (msg) {
        toastTimer = setTimeout(() => {
          set({ toast: null });
        }, 2800);
      }
    },

    setTool: (tool) => set({ tool }),
    setBasemap: (basemap) => set({ basemap }),
    setMapDimPct: (pct) => set({ mapDimPct: Math.max(35, Math.min(100, pct)) }),

    setPrecision: (precision) => {
      set((state) => ({
        precision,
        lzs: state.lzs.map((l) => ({
          ...l,
          mgrs: latlonToMgrsFast(l.lat, l.lon, precision),
        })),
        missions: state.missions.map((m) => ({
          ...m,
          waypoints: m.waypoints.map((w, idx) => {
            const hasLoc = idx === 0 || commandHasLocation(w.command);
            return {
              ...w,
              mgrs:
                hasLoc && (Math.abs(w.lat) > 1e-6 || Math.abs(w.lon) > 1e-6)
                  ? latlonToMgrsFast(w.lat, w.lon, precision)
                  : "—",
            };
          }),
        })),
        geofences: state.geofences.map((g) => ({
          ...g,
          vertices: g.vertices.map((v) => ({
            ...v,
            mgrs: latlonToMgrsFast(v.lat, v.lon, precision),
          })),
        })),
        rallyPoints: state.rallyPoints.map((r) => ({
          ...r,
          mgrs: latlonToMgrsFast(r.lat, r.lon, precision),
        })),
      }));
    },

    toggleLayer: (key) =>
      set((state) => ({
        layers: { ...state.layers, [key]: !state.layers[key] },
      })),

    setBulkMgrsOpen: (open) => set({ bulkMgrsOpen: open }),
    setAutoWpOpen: (open) => set({ autoWpOpen: open }),
    setCacheModalOpen: (open) => set({ cacheModalOpen: open }),
    setBottomDockHeight: (h) => set({ bottomDockHeight: Math.max(150, Math.min(520, h)) }),
    setSplitPct: (pct) => set({ splitPct: Math.max(32, Math.min(76, pct)) }),
    setMinAglWarningM: (m) => {
      set({ minAglWarningM: Math.max(0, m) });
      scheduleElevationRefresh();
    },
    setHoveredTrack: (fraction, sample) =>
      set({ hoveredTrackFraction: fraction, hoveredTrackSample: sample }),

    flyTo: (lat, lon, zoom) =>
      set({ flyToTarget: { lat, lon, zoom, nonce: Date.now() } }),

    fitBounds: (bounds) =>
      set({
        flyToTarget: { lat: 0, lon: 0, bounds, nonce: Date.now() },
      }),

    undo: () => {
      const s = get();
      if (s.past.length === 0) return;
      const prev = s.past[s.past.length - 1];
      const currSnap: WorkspaceSnapshot = {
        lzs: structuredClone(s.lzs),
        activeLzId: s.activeLzId,
        missions: structuredClone(s.missions),
        activeMissionId: s.activeMissionId,
        geofences: structuredClone(s.geofences),
        rallyPoints: structuredClone(s.rallyPoints),
      };
      set({
        ...prev,
        past: s.past.slice(0, -1),
        future: [currSnap, ...s.future.slice(0, MAX_HISTORY - 1)],
      });
      scheduleElevationRefresh();
    },

    redo: () => {
      const s = get();
      if (s.future.length === 0) return;
      const next = s.future[0];
      const currSnap: WorkspaceSnapshot = {
        lzs: structuredClone(s.lzs),
        activeLzId: s.activeLzId,
        missions: structuredClone(s.missions),
        activeMissionId: s.activeMissionId,
        geofences: structuredClone(s.geofences),
        rallyPoints: structuredClone(s.rallyPoints),
      };
      set({
        ...next,
        past: [...s.past, currSnap],
        future: s.future.slice(1),
      });
      scheduleElevationRefresh();
    },

    // ---------------- LZs ----------------
    setActiveLz: (id) =>
      set((state) => ({
        activeLzId: id,
        lzs: state.lzs.map((l) => ({ ...l, isDefault: l.id === id })),
      })),

    addLz: (lat, lon, name) => {
      pushHistory();
      const s = get();
      const id = crypto.randomUUID();
      const labels = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT"];
      const fallbackName =
        name || `LZ ${labels[s.lzs.length] || s.lzs.length + 1}`;
      const newLz: LandingZone = {
        id,
        name: fallbackName,
        mgrs: latlonToMgrsFast(lat, lon, s.precision),
        lat,
        lon,
        elevationMsl: null,
        isDefault: true,
      };
      set({
        lzs: [...s.lzs.map((l) => ({ ...l, isDefault: false })), newLz],
        activeLzId: id,
      });
      void backend.sampleElevation(lat, lon).then((elev) => {
        if (elev !== null) {
          set((st) => ({
            lzs: st.lzs.map((l) =>
              l.id === id ? { ...l, elevationMsl: Math.round(elev) } : l
            ),
          }));
        }
      });
      return id;
    },

    addLzFromMgrs: async (name, mgrsInput) => {
      try {
        const pt = await backend.mgrsToLatlon(mgrsInput);
        const cleanName = name.trim() || undefined;
        get().addLz(pt.lat, pt.lon, cleanName);
        get().flyTo(pt.lat, pt.lon, 14);
        get().setToast(`Added ${cleanName ?? "LZ"}`);
        return true;
      } catch {
        get().setToast("Invalid MGRS");
        return false;
      }
    },

    renameLz: (id, name) => {
      pushHistory();
      set((state) => ({
        lzs: state.lzs.map((l) => (l.id === id ? { ...l, name } : l)),
      }));
    },

    updateLzCoords: (id, lat, lon) => {
      pushHistory();
      const s = get();
      const targetLz = s.lzs.find((l) => l.id === id);
      if (!targetLz) return;
      const updatedLz: LandingZone = {
        ...targetLz,
        lat,
        lon,
        mgrs: latlonToMgrsFast(lat, lon, s.precision),
      };
      set({
        lzs: s.lzs.map((l) => (l.id === id ? updatedLz : l)),
        missions: s.missions.map((m) =>
          m.boundLzId === id && m.lzAutoSnap
            ? applyLzSnapToMission(m, updatedLz, s.precision)
            : m
        ),
      });
      scheduleElevationRefresh();
      void backend.sampleElevation(lat, lon).then((elev) => {
        if (elev !== null) {
          const rounded = Math.round(elev);
          set((st) => {
            const nextLz = st.lzs.find((l) => l.id === id);
            if (!nextLz) return {};
            const syncedLz = { ...nextLz, elevationMsl: rounded };
            return {
              lzs: st.lzs.map((l) => (l.id === id ? syncedLz : l)),
              missions: st.missions.map((m) =>
                m.boundLzId === id && m.lzAutoSnap
                  ? applyLzSnapToMission(m, syncedLz, st.precision)
                  : m
              ),
            };
          });
          scheduleElevationRefresh();
        }
      });
    },

    updateLzFromMgrs: async (id, mgrsInput) => {
      try {
        const pt = await backend.mgrsToLatlon(mgrsInput);
        get().updateLzCoords(id, pt.lat, pt.lon);
        return true;
      } catch {
        get().setToast("Invalid MGRS");
        return false;
      }
    },

    deleteLz: (id) => {
      const s = get();
      if (s.lzs.length <= 1) {
        s.setToast("At least 1 LZ required");
        return;
      }
      pushHistory();
      const remaining = s.lzs.filter((l) => l.id !== id);
      const nextActive =
        s.activeLzId === id ? remaining[0]?.id ?? null : s.activeLzId;
      set({
        lzs: remaining.map((l) => ({ ...l, isDefault: l.id === nextActive })),
        activeLzId: nextActive,
        missions: s.missions.map((m) =>
          m.boundLzId === id
            ? {
                ...m,
                boundLzId: null,
                lzAutoSnap: false,
                waypoints: m.waypoints.map((w) => ({ ...w, lzLocked: false })),
              }
            : m
        ),
      });
    },

    // ---------------- Missions ----------------
    createMission: (vehicle = "vtol") => {
      pushHistory();
      const s = get();
      const activeLz = s.lzs.find((l) => l.id === s.activeLzId) ?? s.lzs[0] ?? null;
      const color = NIGHT_OPS_PALETTE[s.missions.length % NIGHT_OPS_PALETTE.length];
      const name = `Sortie-${String(s.missions.length + 1).padStart(2, "0")}`;
      const id = crypto.randomUUID();
      const waypoints: Waypoint[] = [];
      if (activeLz) {
        waypoints.push(
          makeWp(0, 16, 0, activeLz.lat, activeLz.lon, activeLz.elevationMsl ?? 0, s.precision, true)
        );
        const tkCmd = vehicle === "vtol" ? 84 : 22;
        waypoints.push(
          makeWp(1, tkCmd, 3, activeLz.lat, activeLz.lon, 50, s.precision, true, vehicle === "plane" ? 15 : 0)
        );
        const ldCmd = vehicle === "vtol" ? 85 : 21;
        waypoints.push(
          makeWp(2, ldCmd, 3, activeLz.lat, activeLz.lon, 0, s.precision, true)
        );
      }
      const mission: Mission = {
        id,
        name,
        color,
        visible: true,
        vehicleType: vehicle,
        boundLzId: activeLz?.id ?? null,
        lzAutoSnap: Boolean(activeLz),
        waypoints,
        defaultAlt: 100,
        defaultFrame: 10,
        cruiseSpeedMs: vehicle === "copter" ? 12 : vehicle === "plane" ? 22 : 20,
      };
      set({
        missions: [...s.missions, mission],
        activeMissionId: id,
        selectedWaypointId: null,
      });
      scheduleElevationRefresh();
    },

    setActiveMission: (id) => {
      set({ activeMissionId: id, selectedWaypointId: null });
      scheduleElevationRefresh();
    },

    selectWaypoint: (id) => set({ selectedWaypointId: id }),

    toggleMissionVisibility: (id) =>
      set((state) => ({
        missions: state.missions.map((m) =>
          m.id === id ? { ...m, visible: !m.visible } : m
        ),
      })),

    renameMission: (id, name) => {
      pushHistory();
      set((state) => ({
        missions: state.missions.map((m) => (m.id === id ? { ...m, name } : m)),
      }));
    },

    recolorMission: (id, color) => {
      pushHistory();
      set((state) => ({
        missions: state.missions.map((m) => (m.id === id ? { ...m, color } : m)),
      }));
    },

    setMissionVehicle: (id, vehicleType) => {
      pushHistory();
      set((state) => ({
        missions: state.missions.map((m) => {
          if (m.id !== id) return m;
          const tkCmd = vehicleType === "vtol" ? 84 : 22;
          const ldCmd = vehicleType === "vtol" ? 85 : 21;
          return {
            ...m,
            vehicleType,
            cruiseSpeedMs: vehicleType === "copter" ? 12 : vehicleType === "plane" ? 22 : 20,
            waypoints: m.waypoints.map((w) => {
              if (isTakeoffCmd(w.command)) return { ...w, command: tkCmd };
              if (isLandCmd(w.command)) return { ...w, command: ldCmd };
              return w;
            }),
          };
        }),
      }));
    },

    bindMissionToLz: (missionId, lzId) => {
      pushHistory();
      const s = get();
      const lz = lzId ? s.lzs.find((l) => l.id === lzId) ?? null : null;
      set({
        missions: s.missions.map((m) => {
          if (m.id !== missionId) return m;
          if (!lz) {
            return {
              ...m,
              boundLzId: null,
              lzAutoSnap: false,
              waypoints: m.waypoints.map((w) => ({ ...w, lzLocked: false })),
            };
          }
          const bound: Mission = { ...m, boundLzId: lz.id, lzAutoSnap: true };
          return applyLzSnapToMission(bound, lz, s.precision);
        }),
      });
      scheduleElevationRefresh();
    },

    toggleMissionLzAutoSnap: (missionId) => {
      pushHistory();
      const s = get();
      set({
        missions: s.missions.map((m) => {
          if (m.id !== missionId) return m;
          const nextSnap = !m.lzAutoSnap;
          if (nextSnap && m.boundLzId) {
            const lz = s.lzs.find((l) => l.id === m.boundLzId);
            if (lz) {
              return applyLzSnapToMission({ ...m, lzAutoSnap: true }, lz, s.precision);
            }
          }
          return {
            ...m,
            lzAutoSnap: nextSnap,
            waypoints: nextSnap
              ? m.waypoints
              : m.waypoints.map((w) => ({ ...w, lzLocked: false })),
          };
        }),
      });
      scheduleElevationRefresh();
    },

    duplicateMission: (id) => {
      pushHistory();
      const s = get();
      const src = s.missions.find((m) => m.id === id);
      if (!src) return;
      const newId = crypto.randomUUID();
      const copy: Mission = {
        ...structuredClone(src),
        id: newId,
        name: `${src.name}_copy`,
        color: NIGHT_OPS_PALETTE[s.missions.length % NIGHT_OPS_PALETTE.length],
        waypoints: src.waypoints.map((w) => ({ ...w, id: crypto.randomUUID() })),
      };
      set({ missions: [...s.missions, copy], activeMissionId: newId });
      scheduleElevationRefresh();
    },

    deleteMission: (id) => {
      pushHistory();
      const s = get();
      const remaining = s.missions.filter((m) => m.id !== id);
      set({
        missions: remaining,
        activeMissionId:
          s.activeMissionId === id ? remaining[0]?.id ?? null : s.activeMissionId,
        selectedWaypointId: null,
      });
      scheduleElevationRefresh();
    },

    fitMissionBounds: (id) => {
      const m = get().missions.find((x) => x.id === id);
      if (!m) return;
      const pts = m.waypoints.filter(
        (w, i) => (i > 0 || m.waypoints.length === 1) && commandHasLocation(w.command) && (Math.abs(w.lat) > 1e-6 || Math.abs(w.lon) > 1e-6)
      );
      if (pts.length === 0) return;
      let minLon = Infinity;
      let minLat = Infinity;
      let maxLon = -Infinity;
      let maxLat = -Infinity;
      pts.forEach((p) => {
        minLon = Math.min(minLon, p.lon);
        minLat = Math.min(minLat, p.lat);
        maxLon = Math.max(maxLon, p.lon);
        maxLat = Math.max(maxLat, p.lat);
      });
      if (pts.length === 1) {
        get().flyTo(pts[0].lat, pts[0].lon, 14);
      } else {
        get().fitBounds([
          [minLon, minLat],
          [maxLon, maxLat],
        ]);
      }
    },

    // ---------------- Import / Export ----------------
    importWaypoints: async () => {
      try {
        const s = get();
        const imported = await backend.openAndImportWaypoints(s.precision);
        if (imported.length === 0) return;
        pushHistory();
        const offset = s.missions.length;
        const colored = imported.map((m, idx) => ({
          ...m,
          color: NIGHT_OPS_PALETTE[(offset + idx) % NIGHT_OPS_PALETTE.length],
        }));
        const firstId = colored[0].id;
        set({
          missions: [...s.missions, ...colored],
          activeMissionId: firstId,
        });
        get().fitMissionBounds(firstId);
        get().setToast(`Imported ${colored.length} mission(s)`);
        scheduleElevationRefresh();
      } catch (e) {
        get().setToast(`Import failed: ${String(e)}`);
      }
    },

    exportMission: async (id) => {
      const m = get().missions.find((x) => x.id === id);
      if (!m) return;
      try {
        const res = await backend.exportSingleMission(m);
        if (res) get().setToast(`Exported ${res.missionName}`);
      } catch (e) {
        get().setToast(`Export failed: ${String(e)}`);
      }
    },

    exportBulkMissions: async () => {
      const s = get();
      if (s.missions.length === 0) return;
      try {
        const res = await backend.exportMissionsBulk(s.missions);
        if (res.length > 0) get().setToast(`Exported ${res.length} files`);
      } catch (e) {
        get().setToast(`Bulk export failed: ${String(e)}`);
      }
    },

    addGeneratedMissions: (newMissions) => {
      if (newMissions.length === 0) return;
      pushHistory();
      const s = get();
      const firstId = newMissions[0].id;
      set({
        missions: [...s.missions, ...newMissions],
        activeMissionId: firstId,
      });
      get().fitMissionBounds(firstId);
      get().setToast(`Generated ${newMissions.length} mission(s)`);
      scheduleElevationRefresh();
    },

    // ---------------- Waypoints ----------------
    addWaypointAt: (lat, lon, command) => {
      const s = get();
      const active = s.missions.find((m) => m.id === s.activeMissionId);
      if (!active) {
        s.createMission();
      }
      pushHistory();
      const st = get();
      const m = st.missions.find((x) => x.id === st.activeMissionId);
      if (!m) return;

      const cmd = command ?? (st.tool === "spline" ? 82 : 16);
      const newWp = makeWp(0, cmd, m.defaultFrame, lat, lon, m.defaultAlt, st.precision, false);

      // Always insert between Takeoff (after HOME) and Landing/RTL/DO_LAND_START
      const { maxIdx } = getMissionInsertionBounds(m.waypoints);
      const nextWps = [
        ...m.waypoints.slice(0, maxIdx),
        newWp,
        ...m.waypoints.slice(maxIdx),
      ];

      set({
        missions: st.missions.map((x) =>
          x.id === m.id ? { ...x, waypoints: reindexWaypoints(nextWps) } : x
        ),
        selectedWaypointId: newWp.id,
      });
      scheduleElevationRefresh();
    },

    insertWaypointOnLeg: (legAfterSeq, lat, lon) => {
      const s = get();
      const m = s.missions.find((x) => x.id === s.activeMissionId);
      if (!m) return;
      pushHistory();
      const { minIdx, maxIdx } = getMissionInsertionBounds(m.waypoints);
      const afterIdx = m.waypoints.findIndex((w) => w.seq === legAfterSeq);
      const rawIdx = afterIdx >= 0 ? afterIdx + 1 : maxIdx;
      const insertIdx = Math.max(minIdx, Math.min(maxIdx, rawIdx));
      const newWp = makeWp(0, 16, m.defaultFrame, lat, lon, m.defaultAlt, s.precision, false);
      const nextWps = [
        ...m.waypoints.slice(0, insertIdx),
        newWp,
        ...m.waypoints.slice(insertIdx),
      ];
      set({
        missions: s.missions.map((x) =>
          x.id === m.id ? { ...x, waypoints: reindexWaypoints(nextWps) } : x
        ),
        selectedWaypointId: newWp.id,
      });
      scheduleElevationRefresh();
    },

    updateWaypoint: (missionId, wpId, patch) => {
      pushHistory();
      set((state) => ({
        missions: state.missions.map((m) => {
          if (m.id !== missionId) return m;
          return {
            ...m,
            waypoints: m.waypoints.map((w) =>
              w.id === wpId ? { ...w, ...patch } : w
            ),
          };
        }),
      }));
      scheduleElevationRefresh();
    },

    updateWaypointCoords: (missionId, wpId, lat, lon) => {
      pushHistory();
      const prec = get().precision;
      set((state) => ({
        missions: state.missions.map((m) => {
          if (m.id !== missionId) return m;
          return {
            ...m,
            waypoints: m.waypoints.map((w) =>
              w.id === wpId
                ? {
                    ...w,
                    lat,
                    lon,
                    mgrs: latlonToMgrsFast(lat, lon, prec),
                    lzLocked: false,
                  }
                : w
            ),
          };
        }),
      }));
      scheduleElevationRefresh();
    },

    updateWaypointFromMgrs: async (missionId, wpId, mgrsInput) => {
      try {
        const pt = await backend.mgrsToLatlon(mgrsInput);
        get().updateWaypointCoords(missionId, wpId, pt.lat, pt.lon);
        return true;
      } catch {
        get().setToast("Invalid MGRS");
        return false;
      }
    },

    moveWaypointOrder: (missionId, wpId, dir) => {
      const s = get();
      const m = s.missions.find((x) => x.id === missionId);
      if (!m) return;
      const idx = m.waypoints.findIndex((w) => w.id === wpId);
      if (idx <= 0) return; // Don't reorder HOME (seq 0)
      const target = idx + dir;
      if (target <= 0 || target >= m.waypoints.length) return;
      const wpCmd = m.waypoints[idx].command;
      if (!isTakeoffCmd(wpCmd) && !isLandCmd(wpCmd) && wpCmd !== 20 && wpCmd !== 189) {
        const { minIdx, maxIdx } = getMissionInsertionBounds(m.waypoints);
        if (target < minIdx || target >= maxIdx) return;
      }
      pushHistory();
      const arr = [...m.waypoints];
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      set({
        missions: s.missions.map((x) =>
          x.id === missionId ? { ...x, waypoints: reindexWaypoints(arr) } : x
        ),
      });
      scheduleElevationRefresh();
    },

    insertWaypointBelow: (missionId, wpId) => {
      const s = get();
      const m = s.missions.find((x) => x.id === missionId);
      if (!m) return;
      const idx = m.waypoints.findIndex((w) => w.id === wpId);
      if (idx < 0) return;
      pushHistory();
      const { minIdx, maxIdx } = getMissionInsertionBounds(m.waypoints);
      const insertIdx = Math.max(minIdx, Math.min(maxIdx, idx + 1));
      const base = m.waypoints[idx];
      const lat = base.lat + 0.0012;
      const lon = base.lon + 0.0012;
      const newWp = makeWp(0, 16, m.defaultFrame, lat, lon, m.defaultAlt, s.precision, false);
      const arr = [...m.waypoints.slice(0, insertIdx), newWp, ...m.waypoints.slice(insertIdx)];
      set({
        missions: s.missions.map((x) =>
          x.id === missionId ? { ...x, waypoints: reindexWaypoints(arr) } : x
        ),
        selectedWaypointId: newWp.id,
      });
      scheduleElevationRefresh();
    },

    deleteWaypoint: (missionId, wpId) => {
      const s = get();
      const m = s.missions.find((x) => x.id === missionId);
      if (!m) return;
      const idx = m.waypoints.findIndex((w) => w.id === wpId);
      if (idx <= 0) return; // Keep seq 0 HOME
      pushHistory();
      const next = reindexWaypoints(m.waypoints.filter((w) => w.id !== wpId));
      set({
        missions: s.missions.map((x) => (x.id === missionId ? { ...x, waypoints: next } : x)),
        selectedWaypointId: s.selectedWaypointId === wpId ? null : s.selectedWaypointId,
      });
      scheduleElevationRefresh();
    },

    reverseActiveMission: () => {
      const s = get();
      const m = s.missions.find((x) => x.id === s.activeMissionId);
      if (!m || m.waypoints.length < 3) return;
      pushHistory();
      const home = m.waypoints[0];
      const hasTk = m.waypoints[1] && isTakeoffCmd(m.waypoints[1].command);
      const last = m.waypoints[m.waypoints.length - 1];
      const hasLd = last && isLandCmd(last.command);

      const startIdx = hasTk ? 2 : 1;
      const endIdx = hasLd ? m.waypoints.length - 1 : m.waypoints.length;
      const middle = m.waypoints.slice(startIdx, endIdx).reverse();
      const rebuilt = [
        home,
        ...(hasTk ? [m.waypoints[1]] : []),
        ...middle,
        ...(hasLd ? [last] : []),
      ];
      set({
        missions: s.missions.map((x) =>
          x.id === m.id ? { ...x, waypoints: reindexWaypoints(rebuilt) } : x
        ),
      });
      scheduleElevationRefresh();
    },

    clearActiveMissionWaypoints: () => {
      const s = get();
      const m = s.missions.find((x) => x.id === s.activeMissionId);
      if (!m || m.waypoints.length <= 1) return;
      pushHistory();
      const kept = m.waypoints.filter(
        (w, i) => i === 0 || (w.lzLocked && (isTakeoffCmd(w.command) || isLandCmd(w.command)))
      );
      set({
        missions: s.missions.map((x) =>
          x.id === m.id ? { ...x, waypoints: reindexWaypoints(kept) } : x
        ),
        selectedWaypointId: null,
      });
      scheduleElevationRefresh();
    },

    syncActiveMissionToLz: () => {
      const s = get();
      const m = s.missions.find((x) => x.id === s.activeMissionId);
      if (!m) return;
      const lz =
        (m.boundLzId ? s.lzs.find((l) => l.id === m.boundLzId) : null) ??
        s.lzs.find((l) => l.id === s.activeLzId) ??
        s.lzs[0];
      if (!lz) return;
      pushHistory();
      const snapped = applyLzSnapToMission(
        { ...m, boundLzId: lz.id, lzAutoSnap: true },
        lz,
        s.precision
      );
      set({
        missions: s.missions.map((x) => (x.id === m.id ? snapped : x)),
      });
      s.setToast(`Synced to ${lz.name}`);
      scheduleElevationRefresh();
    },

    bulkUpdateActiveMission: ({ alt, frame, speedMs, convertSpline }) => {
      const s = get();
      const m = s.missions.find((x) => x.id === s.activeMissionId);
      if (!m) return;
      pushHistory();
      let nextWps = m.waypoints.map((w, idx) => {
        if (idx === 0) return w;
        const next = { ...w };
        if (alt !== undefined && !isLandCmd(w.command)) next.alt = alt;
        if (frame !== undefined && !isTakeoffCmd(w.command) && !isLandCmd(w.command)) {
          next.frame = frame;
        }
        if (convertSpline === "toSpline" && w.command === 16) next.command = 82;
        if (convertSpline === "toWaypoint" && w.command === 82) next.command = 16;
        return next;
      });
      if (speedMs !== undefined && speedMs > 0) {
        const speedWp = makeWp(0, 178, 3, 0, 0, 0, s.precision, false, 1, speedMs, -1, 0);
        const insertAt = nextWps[1] && isTakeoffCmd(nextWps[1].command) ? 2 : 1;
        nextWps = [...nextWps.slice(0, insertAt), speedWp, ...nextWps.slice(insertAt)];
      }
      set({
        missions: s.missions.map((x) =>
          x.id === m.id
            ? {
                ...x,
                cruiseSpeedMs: speedMs ?? x.cruiseSpeedMs,
                defaultAlt: alt ?? x.defaultAlt,
                defaultFrame: frame ?? x.defaultFrame,
                waypoints: reindexWaypoints(nextWps),
              }
            : x
        ),
      });
      scheduleElevationRefresh();
    },

    // ---------------- Survey / Approach / Fence / Rally ----------------
    addSurveyVertex: (lat, lon) =>
      set((state) => ({ surveyPolygon: [...state.surveyPolygon, [lat, lon]] })),

    clearSurveyPolygon: () => set({ surveyPolygon: [], surveyPreview: null }),

    setSurveyPreview: (res) => set({ surveyPreview: res }),

    previewSurveyGrid: async (req) => {
      try {
        const res = await backend.generateSurveyGrid(req, get().precision);
        set({ surveyPreview: res });
        return res;
      } catch (e) {
        get().setToast(String(e));
        return null;
      }
    },

    applySurveyGrid: (res, asNewMission) => {
      pushHistory();
      const s = get();
      const activeLz = s.lzs.find((l) => l.id === s.activeLzId) ?? s.lzs[0] ?? null;
      if (asNewMission || !s.activeMissionId) {
        const id = crypto.randomUUID();
        const color = NIGHT_OPS_PALETTE[s.missions.length % NIGHT_OPS_PALETTE.length];
        const home = activeLz
          ? [makeWp(0, 16, 0, activeLz.lat, activeLz.lon, activeLz.elevationMsl ?? 0, s.precision, true)]
          : [];
        const tk = activeLz
          ? [makeWp(1, 22, 3, activeLz.lat, activeLz.lon, 50, s.precision, true)]
          : [];
        const ld = activeLz
          ? [makeWp(0, 21, 3, activeLz.lat, activeLz.lon, 0, s.precision, true)]
          : [];
        const mission: Mission = {
          id,
          name: `Survey-${String(s.missions.length + 1).padStart(2, "0")}`,
          color,
          visible: true,
          vehicleType: "copter",
          boundLzId: activeLz?.id ?? null,
          lzAutoSnap: Boolean(activeLz),
          waypoints: reindexWaypoints([...home, ...tk, ...res.waypoints, ...ld]),
          defaultAlt: res.waypoints[1]?.alt ?? 80,
          defaultFrame: res.waypoints[1]?.frame ?? 3,
          cruiseSpeedMs: 12,
        };
        set({
          missions: [...s.missions, mission],
          activeMissionId: id,
          surveyPolygon: [],
          surveyPreview: null,
          tool: "select",
        });
      } else {
        const m = s.missions.find((x) => x.id === s.activeMissionId);
        if (!m) return;
        const { maxIdx } = getMissionInsertionBounds(m.waypoints);
        const head = m.waypoints.slice(0, maxIdx);
        const tail = m.waypoints.slice(maxIdx);
        const nextWps = reindexWaypoints([...head, ...res.waypoints, ...tail]);
        set({
          missions: s.missions.map((x) => (x.id === m.id ? { ...x, waypoints: nextWps } : x)),
          surveyPolygon: [],
          surveyPreview: null,
          tool: "select",
        });
      }
      scheduleElevationRefresh();
    },

    applyLandingApproach: async (headingDeg, distM, altM) => {
      const s = get();
      const m = s.missions.find((x) => x.id === s.activeMissionId);
      if (!m) return;
      const lz =
        (m.boundLzId ? s.lzs.find((l) => l.id === m.boundLzId) : null) ??
        s.lzs.find((l) => l.id === s.activeLzId) ??
        s.lzs[0];
      if (!lz) return;
      const approachWps = await backend.generateLandingApproach(
        lz,
        headingDeg,
        distM,
        altM,
        m.vehicleType,
        s.precision
      );
      if (approachWps.length === 0) return;
      pushHistory();
      const last = m.waypoints[m.waypoints.length - 1];
      const base = last && isLandCmd(last.command) ? m.waypoints.slice(0, -1) : m.waypoints;
      const next = reindexWaypoints([...base, ...approachWps]);
      set({
        missions: s.missions.map((x) => (x.id === m.id ? { ...x, waypoints: next } : x)),
      });
      scheduleElevationRefresh();
    },

    setFenceDraftKind: (kind) => set({ fenceDraftKind: kind, fenceDraft: [] }),

    addFenceVertex: (lat, lon) =>
      set((state) => ({ fenceDraft: [...state.fenceDraft, [lat, lon]] })),

    finishFenceDraft: (radiusM = 200, maxAltM = 250) => {
      const s = get();
      const isCircle =
        s.fenceDraftKind === "inclusionCircle" || s.fenceDraftKind === "exclusionCircle";
      if ((isCircle && s.fenceDraft.length < 1) || (!isCircle && s.fenceDraft.length < 3)) {
        s.setToast(isCircle ? "Place center point" : "Need 3+ vertices");
        return;
      }
      pushHistory();
      const pts = isCircle ? [s.fenceDraft[0]] : s.fenceDraft;
      const fence: Geofence = {
        id: crypto.randomUUID(),
        name: `Fence-${s.geofences.length + 1}`,
        kind: s.fenceDraftKind,
        vertices: pts.map(([lat, lon]) => ({
          lat,
          lon,
          mgrs: latlonToMgrsFast(lat, lon, s.precision),
        })),
        radiusM: isCircle ? radiusM : null,
        maxAltM,
      };
      set({
        geofences: [...s.geofences, fence],
        fenceDraft: [],
        tool: "select",
      });
    },

    clearFenceDraft: () => set({ fenceDraft: [] }),

    deleteGeofence: (id) => {
      pushHistory();
      set((state) => ({
        geofences: state.geofences.filter((g) => g.id !== id),
      }));
    },

    addRallyPoint: (lat, lon) => {
      pushHistory();
      const s = get();
      const rally: RallyPoint = {
        id: crypto.randomUUID(),
        name: `R${s.rallyPoints.length + 1}`,
        mgrs: latlonToMgrsFast(lat, lon, s.precision),
        lat,
        lon,
        alt: 80,
        frame: 3,
      };
      set({ rallyPoints: [...s.rallyPoints, rally] });
    },

    deleteRallyPoint: (id) => {
      pushHistory();
      set((state) => ({
        rallyPoints: state.rallyPoints.filter((r) => r.id !== id),
      }));
    },

    addMeasurePoint: (lat, lon) =>
      set((state) => ({ measurePoints: [...state.measurePoints, [lat, lon]] })),

    clearMeasurePoints: () => set({ measurePoints: [] }),

    refreshElevationProfile: async () => {
      const s = get();
      const active = s.missions.find((m) => m.id === s.activeMissionId);
      if (!active) {
        set({ elevationProfile: null, elevationLoading: false });
        return;
      }
      const boundLz = active.boundLzId
        ? s.lzs.find((l) => l.id === active.boundLzId)
        : null;
      set({ elevationLoading: true });
      try {
        const prof = await backend.computeElevationProfile(
          active,
          boundLz?.elevationMsl ?? null,
          s.minAglWarningM,
          s.precision
        );
        set({ elevationProfile: prof, elevationLoading: false });
      } catch {
        set({ elevationLoading: false });
      }
    },
  };
});

export async function validateMgrsSafe(input: string): Promise<boolean> {
  try {
    mgrsToLatlonFast(input);
    return true;
  } catch {
    return false;
  }
}
