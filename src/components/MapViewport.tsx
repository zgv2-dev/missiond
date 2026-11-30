import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { backend, esriTileUrlTemplate, isTauri } from "../lib/backend";
import { api } from "../lib/tauri";
import { commandHasLocation } from "../lib/mavCommands";
import {
  catmullRomSpline,
  circlePolygonCoords,
  formatDistance,
  haversineDistanceM,
  initialBearingDeg,
  latlonToMgrsFast,
} from "../lib/mgrsFast";
import { useMissionStore } from "../store/useMissionStore";
import type { LandingZone, Mission } from "../types/mission";
import { MapToolbar } from "./MapToolbar";

interface ContextMenuState {
  x: number;
  y: number;
  lat: number;
  lon: number;
  wpId: string | null;
  missionId: string | null;
}

interface DragState {
  kind: "wp" | "lz";
  id: string;
  missionId?: string;
  lat: number;
  lon: number;
  startX: number;
  startY: number;
  moved: boolean;
}

function buildMissionGeoJson(
  missions: Mission[],
  activeMissionId: string | null,
  selectedWaypointId: string | null,
  drag: DragState | null,
  lzs: LandingZone[]
) {
  const routeFeatures: GeoJSON.Feature[] = [];
  const wpFeatures: GeoJSON.Feature[] = [];
  const arrowFeatures: GeoJSON.Feature[] = [];

  for (const m of missions) {
    if (!m.visible) continue;
    const isActive = m.id === activeMissionId;

    // Resolve live coordinates considering active drag
    const resolvedWps = m.waypoints.map((w, idx) => {
      let lat = w.lat;
      let lon = w.lon;
      if (drag?.kind === "wp" && drag.id === w.id && drag.missionId === m.id) {
        lat = drag.lat;
        lon = drag.lon;
      } else if (
        drag?.kind === "lz" &&
        m.boundLzId === drag.id &&
        m.lzAutoSnap &&
        (idx === 0 || w.lzLocked)
      ) {
        lat = drag.lat;
        lon = drag.lon;
      }
      return { ...w, lat, lon };
    });

    const locWps = resolvedWps.filter(
      (w, idx) =>
        (idx > 0 || resolvedWps.length === 1) &&
        commandHasLocation(w.command) &&
        (Math.abs(w.lat) > 1e-6 || Math.abs(w.lon) > 1e-6)
    );

    if (locWps.length >= 2) {
      const pathCoords = catmullRomSpline(locWps);
      routeFeatures.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: pathCoords },
        properties: {
          missionId: m.id,
          color: m.color,
          active: isActive ? 1 : 0,
        },
      });

      // Directional mid-leg arrows
      for (let i = 0; i < locWps.length - 1; i++) {
        const a = locWps[i];
        const b = locWps[i + 1];
        const dist = haversineDistanceM(a.lat, a.lon, b.lat, b.lon);
        if (dist > 30) {
          const midLat = (a.lat + b.lat) * 0.5;
          const midLon = (a.lon + b.lon) * 0.5;
          const bearing = initialBearingDeg(a.lat, a.lon, b.lat, b.lon);
          arrowFeatures.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [midLon, midLat] },
            properties: {
              color: m.color,
              bearing,
              active: isActive ? 1 : 0,
            },
          });
        }
      }
    }

    // Loiter radius rings + numbered WP badges (strictly sequential 1, 2, 3...)
    locWps.forEach((w, displayIdx) => {
      if (
        (w.command === 17 || w.command === 18 || w.command === 19 || w.command === 31) &&
        w.param3 > 5
      ) {
        routeFeatures.push({
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: circlePolygonCoords(w.lat, w.lon, Math.min(w.param3, 2500), 40),
          },
          properties: {
            missionId: m.id,
            color: m.color,
            active: isActive ? 1 : 0,
            isLoiter: 1,
          },
        });
      }

      wpFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [w.lon, w.lat] },
        properties: {
          wpId: w.id,
          missionId: m.id,
          seq: w.seq,
          label: String(displayIdx + 1),
          color: m.color,
          active: isActive ? 1 : 0,
          selected: w.id === selectedWaypointId ? 1 : 0,
          lzLocked: w.lzLocked ? 1 : 0,
        },
      });
    });
  }

  // Also ensure LZ preview list reflects drag
  const lzFeatures: GeoJSON.Feature[] = [];
  for (const lz of lzs) {
    const lat = drag?.kind === "lz" && drag.id === lz.id ? drag.lat : lz.lat;
    const lon = drag?.kind === "lz" && drag.id === lz.id ? drag.lon : lz.lon;
    lzFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon, lat] },
      properties: {
        lzId: lz.id,
        name: lz.name,
        active: lz.isDefault ? 1 : 0,
      },
    });
  }

  return {
    routes: { type: "FeatureCollection", features: routeFeatures } as GeoJSON.FeatureCollection,
    arrows: { type: "FeatureCollection", features: arrowFeatures } as GeoJSON.FeatureCollection,
    wps: { type: "FeatureCollection", features: wpFeatures } as GeoJSON.FeatureCollection,
    lzs: { type: "FeatureCollection", features: lzFeatures } as GeoJSON.FeatureCollection,
  };
}

function createArrowIcon(): ImageData {
  const c = document.createElement("canvas");
  c.width = 24;
  c.height = 24;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(12, 3);
  ctx.lineTo(20, 19);
  ctx.lineTo(12, 15);
  ctx.lineTo(4, 19);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, 24, 24);
}

let tileProtocolRegistered = false;

function ensureTauriTileProtocol() {
  if (tileProtocolRegistered || !isTauri()) return;
  tileProtocolRegistered = true;
  maplibregl.addProtocol("missiond-tile", async (params) => {
    const match = params.url.match(/esri\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/);
    if (!match) {
      throw new Error(`Invalid tile URL: ${params.url}`);
    }
    const [, style, z, y, x] = match;
    const raw = await api.fetchEsriTile(style, Number(z), Number(y), Number(x));
    const data =
      raw instanceof ArrayBuffer
        ? raw
        : new Uint8Array(raw as ArrayLike<number>).buffer;
    return { data };
  });
}

export function MapViewport() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef(false);
  const mgrsHudRef = useRef<HTMLSpanElement>(null);
  const zoomHudRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const rafDragRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);

  const lzs = useMissionStore((s) => s.lzs);
  const missions = useMissionStore((s) => s.missions);
  const activeMissionId = useMissionStore((s) => s.activeMissionId);
  const selectedWaypointId = useMissionStore((s) => s.selectedWaypointId);
  const geofences = useMissionStore((s) => s.geofences);
  const fenceDraft = useMissionStore((s) => s.fenceDraft);
  const fenceDraftKind = useMissionStore((s) => s.fenceDraftKind);
  const rallyPoints = useMissionStore((s) => s.rallyPoints);
  const surveyPolygon = useMissionStore((s) => s.surveyPolygon);
  const surveyPreview = useMissionStore((s) => s.surveyPreview);
  const measurePoints = useMissionStore((s) => s.measurePoints);
  const hoveredTrackSample = useMissionStore((s) => s.hoveredTrackSample);
  const layers = useMissionStore((s) => s.layers);
  const basemap = useMissionStore((s) => s.basemap);
  const mapDimPct = useMissionStore((s) => s.mapDimPct);
  const precision = useMissionStore((s) => s.precision);
  const tool = useMissionStore((s) => s.tool);
  const flyToTarget = useMissionStore((s) => s.flyToTarget);

  const measureText = useMemo(() => {
    if (measurePoints.length < 2) return null;
    let total = 0;
    for (let i = 0; i < measurePoints.length - 1; i++) {
      total += haversineDistanceM(
        measurePoints[i][0],
        measurePoints[i][1],
        measurePoints[i + 1][0],
        measurePoints[i + 1][1]
      );
    }
    const last = measurePoints[measurePoints.length - 1];
    const prev = measurePoints[measurePoints.length - 2];
    const brg = Math.round(initialBearingDeg(prev[0], prev[1], last[0], last[1]));
    return `${formatDistance(total)} · ${brg}°`;
  }, [measurePoints]);

  // Initialize MapLibre GL JS WebGL engine
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    ensureTauriTileProtocol();

    const initialLz = useMissionStore.getState().lzs[0];
    const center: [number, number] = initialLz
      ? [initialLz.lon, initialLz.lat]
      : [-1.78, 51.45];

    const map = new maplibregl.Map({
      container: el,
      center,
      zoom: 13.4,
      pitch: 0,
      maxZoom: 19,
      minZoom: 2,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          "esri-imagery": {
            type: "raster",
            tiles: [esriTileUrlTemplate("imagery")],
            tileSize: 256,
            maxzoom: 19,
            attribution: "Esri",
          },
          "esri-topo": {
            type: "raster",
            tiles: [esriTileUrlTemplate("topo")],
            tileSize: 256,
            maxzoom: 19,
            attribution: "Esri",
          },
          "esri-street": {
            type: "raster",
            tiles: [esriTileUrlTemplate("street")],
            tileSize: 256,
            maxzoom: 19,
            attribution: "Esri",
          },
          "esri-hybrid": {
            type: "raster",
            tiles: [esriTileUrlTemplate("hybrid")],
            tileSize: 256,
            maxzoom: 19,
          },
        },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#090E0B" } },
          {
            id: "layer-imagery",
            type: "raster",
            source: "esri-imagery",
            paint: { "raster-brightness-max": 0.78, "raster-contrast": -0.04 },
          },
          {
            id: "layer-topo",
            type: "raster",
            source: "esri-topo",
            layout: { visibility: "none" },
            paint: { "raster-brightness-max": 0.78 },
          },
          {
            id: "layer-street",
            type: "raster",
            source: "esri-street",
            layout: { visibility: "none" },
            paint: { "raster-brightness-max": 0.78 },
          },
          {
            id: "layer-hybrid",
            type: "raster",
            source: "esri-hybrid",
            layout: { visibility: "none" },
            paint: { "raster-opacity": 0.85 },
          },
        ],
      },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: false }), "top-right");

    const refreshMgrsGrid = async () => {
      const state = useMissionStore.getState();
      const src = map.getSource("mgrs-grid-src") as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      if (!state.layers.mgrsGrid) {
        src.setData({ type: "FeatureCollection", features: [] });
        return;
      }
      const b = map.getBounds();
      const data = await backend.getMgrsGrid(
        b.getSouth(),
        b.getWest(),
        b.getNorth(),
        b.getEast(),
        map.getZoom()
      );
      src.setData(data as unknown as GeoJSON.FeatureCollection);
    };

    map.on("load", () => {
      mapReadyRef.current = true;
      map.addImage("mission-arrow", createArrowIcon(), { sdf: true });

      const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

      map.addSource("mgrs-grid-src", { type: "geojson", data: empty });
      map.addSource("geofence-src", { type: "geojson", data: empty });
      map.addSource("survey-src", { type: "geojson", data: empty });
      map.addSource("missions-routes-src", { type: "geojson", data: empty });
      map.addSource("missions-arrows-src", { type: "geojson", data: empty });
      map.addSource("missions-wps-src", { type: "geojson", data: empty });
      map.addSource("rally-src", { type: "geojson", data: empty });
      map.addSource("lz-src", { type: "geojson", data: empty });
      map.addSource("measure-src", { type: "geojson", data: empty });
      map.addSource("elev-cursor-src", { type: "geojson", data: empty });

      // 1. MGRS Grid
      map.addLayer({
        id: "mgrs-grid-lines",
        type: "line",
        source: "mgrs-grid-src",
        filter: ["!=", ["get", "kind"], "squareLabel"],
        paint: {
          "line-color": "#6FBC91",
          "line-opacity": ["case", ["==", ["get", "major"], true], 0.30, 0.14],
          "line-width": ["case", ["==", ["get", "major"], true], 1.2, 0.7],
        },
      });
      map.addLayer({
        id: "mgrs-grid-labels",
        type: "symbol",
        source: "mgrs-grid-src",
        filter: ["==", ["get", "kind"], "squareLabel"],
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
          "text-size": 12,
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "rgba(154, 203, 176, 0.58)",
          "text-halo-color": "rgba(9, 14, 11, 0.85)",
          "text-halo-width": 1.2,
        },
      });

      // 2. Geofences
      map.addLayer({
        id: "geofence-fill",
        type: "fill",
        source: "geofence-src",
        filter: ["==", "$type", "Polygon"],
        paint: {
          "fill-color": ["case", ["==", ["get", "exclusion"], 1], "#A8544B", "#6FBC91"],
          "fill-opacity": 0.08,
        },
      });
      map.addLayer({
        id: "geofence-line",
        type: "line",
        source: "geofence-src",
        paint: {
          "line-color": ["case", ["==", ["get", "exclusion"], 1], "#A8544B", "#C4944E"],
          "line-width": 2,
          "line-dasharray": [4, 3],
        },
      });

      // 3. Survey Polygon + Transects
      map.addLayer({
        id: "survey-fill",
        type: "fill",
        source: "survey-src",
        filter: ["==", "$type", "Polygon"],
        paint: { "fill-color": "#B86D88", "fill-opacity": 0.12 },
      });
      map.addLayer({
        id: "survey-lines",
        type: "line",
        source: "survey-src",
        paint: { "line-color": "#B86D88", "line-width": 1.8 },
      });

      // 4. Mission Routes & Loiter Rings
      map.addLayer({
        id: "missions-routes-line",
        type: "line",
        source: "missions-routes-src",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": [
            "case",
            ["==", ["get", "isLoiter"], 1],
            1.4,
            ["==", ["get", "active"], 1],
            3.0,
            1.8,
          ],
          "line-opacity": [
            "case",
            ["==", ["get", "isLoiter"], 1],
            0.55,
            ["==", ["get", "active"], 1],
            0.95,
            0.7,
          ],
        },
      });

      map.addLayer({
        id: "missions-arrows",
        type: "symbol",
        source: "missions-arrows-src",
        layout: {
          "icon-image": "mission-arrow",
          "icon-size": 0.55,
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
        },
        paint: {
          "icon-color": ["get", "color"],
          "icon-opacity": ["case", ["==", ["get", "active"], 1], 0.95, 0.7],
        },
      });

      // 5. Waypoint Badges
      map.addLayer({
        id: "missions-wps-circles",
        type: "circle",
        source: "missions-wps-src",
        paint: {
          "circle-radius": [
            "case",
            ["==", ["get", "selected"], 1],
            12,
            ["==", ["get", "active"], 1],
            9.5,
            7.5,
          ],
          "circle-color": "#0E1511",
          "circle-stroke-color": [
            "case",
            ["==", ["get", "selected"], 1],
            "#E2F0E8",
            ["get", "color"],
          ],
          "circle-stroke-width": ["case", ["==", ["get", "selected"], 1], 2.5, 2],
        },
      });
      map.addLayer({
        id: "missions-wps-labels",
        type: "symbol",
        source: "missions-wps-src",
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
          "text-size": 10,
          "text-allow-overlap": true,
        },
        paint: { "text-color": "#C8D8CE" },
      });

      // 6. Rally Points
      map.addLayer({
        id: "rally-circles",
        type: "circle",
        source: "rally-src",
        paint: {
          "circle-radius": 8,
          "circle-color": "#131D17",
          "circle-stroke-color": "#C4944E",
          "circle-stroke-width": 2,
        },
      });
      map.addLayer({
        id: "rally-labels",
        type: "symbol",
        source: "rally-src",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 9.5,
          "text-offset": [0, 1.4],
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#C4944E",
          "text-halo-color": "#090E0B",
          "text-halo-width": 1.2,
        },
      });

      // 7. LZ Concentric Beacons
      map.addLayer({
        id: "lz-outer",
        type: "circle",
        source: "lz-src",
        paint: {
          "circle-radius": 18,
          "circle-color": "transparent",
          "circle-stroke-color": ["case", ["==", ["get", "active"], 1], "#6FBC91", "#5C7C6B"],
          "circle-stroke-width": ["case", ["==", ["get", "active"], 1], 1.8, 1.2],
          "circle-stroke-opacity": 0.7,
        },
      });
      map.addLayer({
        id: "lz-center",
        type: "circle",
        source: "lz-src",
        paint: {
          "circle-radius": 10,
          "circle-color": "#0E1511",
          "circle-stroke-color": ["case", ["==", ["get", "active"], 1], "#6FBC91", "#5C7C6B"],
          "circle-stroke-width": 2,
        },
      });
      map.addLayer({
        id: "lz-h",
        type: "symbol",
        source: "lz-src",
        layout: {
          "text-field": "H",
          "text-size": 10.5,
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": ["case", ["==", ["get", "active"], 1], "#8FD1AB", "#7F9A8A"],
        },
      });
      map.addLayer({
        id: "lz-name",
        type: "symbol",
        source: "lz-src",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 10,
          "text-offset": [0, 2.3],
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#C8D8CE",
          "text-halo-color": "#090E0B",
          "text-halo-width": 1.5,
        },
      });

      // 8. Measure Layer
      map.addLayer({
        id: "measure-line",
        type: "line",
        source: "measure-src",
        paint: {
          "line-color": "#8DC3CF",
          "line-width": 2,
          "line-dasharray": [3, 2],
        },
      });
      map.addLayer({
        id: "measure-pts",
        type: "circle",
        source: "measure-src",
        filter: ["==", "$type", "Point"],
        paint: {
          "circle-radius": 4.5,
          "circle-color": "#8DC3CF",
          "circle-stroke-color": "#090E0B",
          "circle-stroke-width": 1.5,
        },
      });

      // 9. Elevation Sync Cursor
      map.addLayer({
        id: "elev-cursor-ring",
        type: "circle",
        source: "elev-cursor-src",
        paint: {
          "circle-radius": 11,
          "circle-color": "rgba(111, 188, 145, 0.22)",
          "circle-stroke-color": "#6FBC91",
          "circle-stroke-width": 1.8,
        },
      });

      // Trigger initial sync of GeoJSON layers + MGRS grid
      const s = useMissionStore.getState();
      const geo = buildMissionGeoJson(s.missions, s.activeMissionId, s.selectedWaypointId, null, s.lzs);
      (map.getSource("missions-routes-src") as maplibregl.GeoJSONSource).setData(geo.routes);
      (map.getSource("missions-arrows-src") as maplibregl.GeoJSONSource).setData(geo.arrows);
      (map.getSource("missions-wps-src") as maplibregl.GeoJSONSource).setData(geo.wps);
      (map.getSource("lz-src") as maplibregl.GeoJSONSource).setData(geo.lzs);
      void refreshMgrsGrid();

      const setGrabCursor = (grab: boolean) => {
        const t = useMissionStore.getState().tool;
        if (t === "select" || t === "insert" || t === "wp" || t === "spline") {
          map.getCanvas().style.cursor = grab ? "grab" : "";
        }
      };
      map.on("mouseenter", "missions-wps-circles", () => setGrabCursor(true));
      map.on("mouseleave", "missions-wps-circles", () => setGrabCursor(false));
      map.on("mouseenter", "lz-center", () => setGrabCursor(true));
      map.on("mouseleave", "lz-center", () => setGrabCursor(false));
    });

    map.on("moveend", () => {
      void refreshMgrsGrid();
    });

    map.on("zoom", () => {
      if (zoomHudRef.current) {
        zoomHudRef.current.textContent = `Z${map.getZoom().toFixed(1)}`;
      }
    });

    // Zero-React-Render 60fps pointer interactions & rAF dragging
    map.on("mousemove", (e) => {
      const prec = useMissionStore.getState().precision;
      if (mgrsHudRef.current) {
        mgrsHudRef.current.textContent = latlonToMgrsFast(e.lngLat.lat, e.lngLat.lng, prec);
      }

      if (dragRef.current) {
        if (!dragRef.current.moved) {
          const distPx = Math.hypot(
            e.point.x - dragRef.current.startX,
            e.point.y - dragRef.current.startY
          );
          if (distPx > 3) {
            dragRef.current.moved = true;
            map.getCanvas().style.cursor = "grabbing";
          }
        }
        dragRef.current.lat = e.lngLat.lat;
        dragRef.current.lon = e.lngLat.lng;
        if (dragRef.current.moved && rafDragRef.current === null) {
          rafDragRef.current = requestAnimationFrame(() => {
            rafDragRef.current = null;
            const st = useMissionStore.getState();
            const geo = buildMissionGeoJson(
              st.missions,
              st.activeMissionId,
              st.selectedWaypointId,
              dragRef.current,
              st.lzs
            );
            (map.getSource("missions-routes-src") as maplibregl.GeoJSONSource | undefined)?.setData(
              geo.routes
            );
            (map.getSource("missions-arrows-src") as maplibregl.GeoJSONSource | undefined)?.setData(
              geo.arrows
            );
            (map.getSource("missions-wps-src") as maplibregl.GeoJSONSource | undefined)?.setData(
              geo.wps
            );
            (map.getSource("lz-src") as maplibregl.GeoJSONSource | undefined)?.setData(geo.lzs);
          });
        }
      }
    });

    map.on("mousedown", (e) => {
      if (e.originalEvent.button !== 0) return;
      const st = useMissionStore.getState();
      if (
        st.tool !== "select" &&
        st.tool !== "insert" &&
        st.tool !== "wp" &&
        st.tool !== "spline"
      ) {
        return;
      }

      const wpHits = map.queryRenderedFeatures(e.point, { layers: ["missions-wps-circles"] });
      if (wpHits.length > 0) {
        const props = wpHits[0].properties as Record<string, unknown>;
        const wpId = String(props.wpId);
        const missionId = String(props.missionId);
        const lzLocked = Number(props.lzLocked) === 1;
        suppressClickRef.current = true;
        st.setActiveMission(missionId);
        st.selectWaypoint(wpId);
        if (!lzLocked) {
          map.dragPan.disable();
          dragRef.current = {
            kind: "wp",
            id: wpId,
            missionId,
            lat: e.lngLat.lat,
            lon: e.lngLat.lng,
            startX: e.point.x,
            startY: e.point.y,
            moved: false,
          };
        }
        return;
      }

      const lzHits = map.queryRenderedFeatures(e.point, { layers: ["lz-center"] });
      if (lzHits.length > 0) {
        const props = lzHits[0].properties as Record<string, unknown>;
        const lzId = String(props.lzId);
        suppressClickRef.current = true;
        st.setActiveLz(lzId);
        map.dragPan.disable();
        dragRef.current = {
          kind: "lz",
          id: lzId,
          lat: e.lngLat.lat,
          lon: e.lngLat.lng,
          startX: e.point.x,
          startY: e.point.y,
          moved: false,
        };
      }
    });

    const endDrag = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      map.dragPan.enable();
      map.getCanvas().style.cursor = "";
      if (drag.moved) {
        const st = useMissionStore.getState();
        if (drag.kind === "wp" && drag.missionId) {
          st.updateWaypointCoords(drag.missionId, drag.id, drag.lat, drag.lon);
        } else if (drag.kind === "lz") {
          st.updateLzCoords(drag.id, drag.lat, drag.lon);
        }
      }
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    };
    map.on("mouseup", endDrag);

    map.on("click", (e) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      setCtxMenu(null);
      const st = useMissionStore.getState();
      const lat = e.lngLat.lat;
      const lon = e.lngLat.lng;

      switch (st.tool) {
        case "wp":
          st.addWaypointAt(lat, lon, 16);
          break;
        case "spline":
          st.addWaypointAt(lat, lon, 82);
          break;
        case "insert": {
          const m = st.missions.find((x) => x.id === st.activeMissionId);
          if (!m || m.waypoints.length < 2) {
            st.addWaypointAt(lat, lon, 16);
            break;
          }
          let bestSeq = m.waypoints[m.waypoints.length - 1].seq;
          let bestDist = Infinity;
          for (let i = 1; i < m.waypoints.length - 1; i++) {
            const a = m.waypoints[i];
            const b = m.waypoints[i + 1];
            if (!commandHasLocation(a.command) || !commandHasLocation(b.command)) continue;
            const d =
              haversineDistanceM(a.lat, a.lon, lat, lon) +
              haversineDistanceM(b.lat, b.lon, lat, lon) -
              haversineDistanceM(a.lat, a.lon, b.lat, b.lon);
            if (d < bestDist) {
              bestDist = d;
              bestSeq = a.seq;
            }
          }
          st.insertWaypointOnLeg(bestSeq, lat, lon);
          break;
        }
        case "survey":
          st.addSurveyVertex(lat, lon);
          break;
        case "fence":
          st.addFenceVertex(lat, lon);
          break;
        case "rally":
          st.addRallyPoint(lat, lon);
          break;
        case "lz":
          if (e.originalEvent.shiftKey && st.activeLzId) {
            st.updateLzCoords(st.activeLzId, lat, lon);
          } else {
            st.addLz(lat, lon);
          }
          st.setTool("select");
          break;
        case "measure":
          st.addMeasurePoint(lat, lon);
          break;
        case "select":
          break;
      }
    });

    map.on("contextmenu", (e) => {
      e.preventDefault();
      const wpHits = map.queryRenderedFeatures(e.point, { layers: ["missions-wps-circles"] });
      const wpProps = wpHits[0]?.properties as Record<string, unknown> | undefined;
      setCtxMenu({
        x: e.point.x,
        y: e.point.y,
        lat: e.lngLat.lat,
        lon: e.lngLat.lng,
        wpId: wpProps ? String(wpProps.wpId) : null,
        missionId: wpProps ? String(wpProps.missionId) : null,
      });
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);

    return () => {
      ro.disconnect();
      if (rafDragRef.current) cancelAnimationFrame(rafDragRef.current);
      mapReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync missions, LZs, selected WP into MapLibre GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const geo = buildMissionGeoJson(missions, activeMissionId, selectedWaypointId, dragRef.current, lzs);
    (map.getSource("missions-routes-src") as maplibregl.GeoJSONSource | undefined)?.setData(geo.routes);
    (map.getSource("missions-arrows-src") as maplibregl.GeoJSONSource | undefined)?.setData(geo.arrows);
    (map.getSource("missions-wps-src") as maplibregl.GeoJSONSource | undefined)?.setData(geo.wps);
    (map.getSource("lz-src") as maplibregl.GeoJSONSource | undefined)?.setData(geo.lzs);
  }, [missions, activeMissionId, selectedWaypointId, lzs]);

  // Sync geofences & draft
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource("geofence-src") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!layers.geofence) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    const features: GeoJSON.Feature[] = [];
    for (const gf of geofences) {
      const exclusion = gf.kind === "exclusionPolygon" || gf.kind === "exclusionCircle" ? 1 : 0;
      if (gf.radiusM && gf.vertices[0]) {
        const ring = circlePolygonCoords(gf.vertices[0].lat, gf.vertices[0].lon, gf.radiusM, 48);
        features.push({
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [ring] },
          properties: { exclusion },
        });
      } else if (gf.vertices.length >= 3) {
        const ring = [...gf.vertices.map((v) => [v.lon, v.lat] as [number, number]), [gf.vertices[0].lon, gf.vertices[0].lat]];
        features.push({
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [ring] },
          properties: { exclusion },
        });
      }
    }
    if (fenceDraft.length >= 2) {
      const exclusion = fenceDraftKind.startsWith("exclusion") ? 1 : 0;
      features.push({
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: fenceDraft.map(([lat, lon]) => [lon, lat]),
        },
        properties: { exclusion },
      });
    }
    src.setData({ type: "FeatureCollection", features });
  }, [geofences, fenceDraft, fenceDraftKind, layers.geofence]);

  // Sync survey polygon & transects
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource("survey-src") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!layers.survey) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    const features: GeoJSON.Feature[] = [];
    if (surveyPolygon.length >= 3) {
      const ring = [
        ...surveyPolygon.map(([lat, lon]) => [lon, lat] as [number, number]),
        [surveyPolygon[0][1], surveyPolygon[0][0]],
      ];
      features.push({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [ring] },
        properties: {},
      });
    } else if (surveyPolygon.length === 2) {
      features.push({
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: surveyPolygon.map(([lat, lon]) => [lon, lat]),
        },
        properties: {},
      });
    }
    if (surveyPreview) {
      surveyPreview.transects.forEach(([a, b]) => {
        features.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: [[a[1], a[0]], [b[1], b[0]]] },
          properties: {},
        });
      });
    }
    src.setData({ type: "FeatureCollection", features });
  }, [surveyPolygon, surveyPreview, layers.survey]);

  // Sync rally points
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource("rally-src") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!layers.rally) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    src.setData({
      type: "FeatureCollection",
      features: rallyPoints.map((r) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [r.lon, r.lat] },
        properties: { name: r.name },
      })),
    });
  }, [rallyPoints, layers.rally]);

  // Sync measure line
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource("measure-src") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = [];
    if (measurePoints.length >= 2) {
      features.push({
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: measurePoints.map(([lat, lon]) => [lon, lat]),
        },
        properties: {},
      });
    }
    measurePoints.forEach(([lat, lon]) => {
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lon, lat] },
        properties: {},
      });
    });
    src.setData({ type: "FeatureCollection", features });
  }, [measurePoints]);

  // Sync elevation hover cursor
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource("elev-cursor-src") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: hoveredTrackSample
        ? [
            {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [hoveredTrackSample.lon, hoveredTrackSample.lat],
              },
              properties: {},
            },
          ]
        : [],
    });
  }, [hoveredTrackSample]);

  // Sync MGRS grid layer toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource("mgrs-grid-src") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!layers.mgrsGrid) {
      src.setData({ type: "FeatureCollection", features: [] });
    } else {
      const b = map.getBounds();
      void backend
        .getMgrsGrid(b.getSouth(), b.getWest(), b.getNorth(), b.getEast(), map.getZoom())
        .then((data) => src.setData(data as unknown as GeoJSON.FeatureCollection));
    }
  }, [layers.mgrsGrid]);

  // Sync basemap, hybrid labels, and night dimmer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const dim = mapDimPct / 100;
    const mapLayers: Array<[string, boolean]> = [
      ["layer-imagery", basemap === "imagery"],
      ["layer-topo", basemap === "topo"],
      ["layer-street", basemap === "street"],
      ["layer-hybrid", layers.hybridLabels],
    ];
    mapLayers.forEach(([id, vis]) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", vis ? "visible" : "none");
        if (id !== "layer-hybrid") {
          map.setPaintProperty(id, "raster-brightness-max", dim);
        }
      }
    });
  }, [basemap, layers.hybridLabels, mapDimPct]);

  // Handle flyTo / fitBounds requests
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    if (flyToTarget.bounds) {
      map.fitBounds(flyToTarget.bounds, { padding: 70, maxZoom: 16, duration: 550 });
    } else {
      map.flyTo({
        center: [flyToTarget.lon, flyToTarget.lat],
        zoom: flyToTarget.zoom ?? map.getZoom(),
        duration: 550,
      });
    }
  }, [flyToTarget]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      const st = useMissionStore.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && st.selectedWaypointId && st.activeMissionId) {
        e.preventDefault();
        st.deleteWaypoint(st.activeMissionId, st.selectedWaypointId);
        return;
      }
      switch (e.key.toLowerCase()) {
        case "v":
          st.setTool("select");
          break;
        case "w":
          st.setTool("wp");
          break;
        case "s":
          st.setTool("spline");
          break;
        case "i":
          st.setTool("insert");
          break;
        case "p":
          st.setTool("survey");
          st.setAutoWpOpen(true);
          break;
        case "g":
          st.setTool("fence");
          break;
        case "r":
          st.setTool("rally");
          break;
        case "l":
          st.setTool("lz");
          break;
        case "m":
          st.setTool("measure");
          break;
        case "escape":
          setCtxMenu(null);
          st.setTool("select");
          st.clearMeasurePoints();
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const cursorClass = tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair";

  return (
    <div className={`relative flex-1 min-w-0 h-full bg-[#090E0B] overflow-hidden ${cursorClass}`}>
      <div ref={containerRef} className="w-full h-full" />

      <MapToolbar />

      {/* Strictly MGRS-Only Bottom-Left HUD Pill */}
      <div className="pointer-events-none absolute left-3 bottom-3 z-10 bg-[#0E1511]/92 border border-[#6FBC91]/30 px-3 py-1.5 bevel-sm font-tech text-[11px] text-[#C8D8CE] flex items-center gap-2.5">
        <span ref={mgrsHudRef} className="font-semibold">
          {lzs[0]?.mgrs ?? latlonToMgrsFast(51.45, -1.78, precision)}
        </span>
        <span className="text-[#6FBC91]/25">|</span>
        <span ref={zoomHudRef} className="text-[#7F9A8A]">
          Z13.4
        </span>
        {measureText && (
          <>
            <span className="text-[#6FBC91]/25">|</span>
            <span className="text-[#8DC3CF]">{measureText}</span>
          </>
        )}
      </div>

      {/* Right-click context menu */}
      {ctxMenu && (
        <div
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="absolute z-30 min-w-[156px] bg-[#0E1511] border border-[#6FBC91]/35 bevel-sm p-1 font-tech text-[11px] shadow-xl"
        >
          <button
            onClick={() => {
              useMissionStore.getState().addWaypointAt(ctxMenu.lat, ctxMenu.lon, 16);
              setCtxMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 hover:bg-[#18251E] text-[#C8D8CE] cursor-pointer"
          >
            + Add WP
          </button>
          <button
            onClick={() => {
              const st = useMissionStore.getState();
              if (st.activeLzId) st.updateLzCoords(st.activeLzId, ctxMenu.lat, ctxMenu.lon);
              else st.addLz(ctxMenu.lat, ctxMenu.lon);
              setCtxMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 hover:bg-[#18251E] text-[#8FD1AB] cursor-pointer"
          >
            Move Active LZ
          </button>
          <button
            onClick={() => {
              useMissionStore.getState().addRallyPoint(ctxMenu.lat, ctxMenu.lon);
              setCtxMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 hover:bg-[#18251E] text-[#C4944E] cursor-pointer"
          >
            + Add Rally
          </button>
          {ctxMenu.wpId && ctxMenu.missionId && (
            <button
              onClick={() => {
                useMissionStore.getState().deleteWaypoint(ctxMenu.missionId!, ctxMenu.wpId!);
                setCtxMenu(null);
              }}
              className="w-full text-left px-2.5 py-1.5 hover:bg-[#18251E] text-[#A8544B] border-t border-[#6FBC91]/15 mt-0.5 pt-1.5 cursor-pointer"
            >
              Delete WP
            </button>
          )}
        </div>
      )}
    </div>
  );
}
