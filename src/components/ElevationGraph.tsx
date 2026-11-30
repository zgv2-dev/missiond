import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { commandHasLocation } from "../lib/mavCommands";
import { formatDistance } from "../lib/mgrsFast";
import { useMissionStore } from "../store/useMissionStore";

interface DragAltState {
  seq: number;
  wpId: string;
  previewAlt: number;
  previewFlightMsl: number;
}

export function ElevationGraph() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragAltRef = useRef<DragAltState | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    agl: number;
    terr: number;
    flt: number;
    mgrs: string;
    dist: number;
    warning: boolean;
  } | null>(null);

  const missions = useMissionStore((s) => s.missions);
  const activeMissionId = useMissionStore((s) => s.activeMissionId);
  const profile = useMissionStore((s) => s.elevationProfile);
  const loading = useMissionStore((s) => s.elevationLoading);
  const minAglWarningM = useMissionStore((s) => s.minAglWarningM);
  const hoveredTrackFraction = useMissionStore((s) => s.hoveredTrackFraction);

  const setMinAglWarningM = useMissionStore((s) => s.setMinAglWarningM);
  const setHoveredTrack = useMissionStore((s) => s.setHoveredTrack);
  const refreshElevationProfile = useMissionStore((s) => s.refreshElevationProfile);
  const updateWaypoint = useMissionStore((s) => s.updateWaypoint);

  const mission = missions.find((m) => m.id === activeMissionId) ?? null;

  // Compute plot scales & draw on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    const W = rect.width;
    const H = rect.height;
    ctx.clearRect(0, 0, W, H);

    // Subtle oscilloscope sage grid
    ctx.strokeStyle = "rgba(111, 188, 145, 0.08)";
    ctx.lineWidth = 1;
    for (let y = 20; y < H; y += 30) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    for (let x = 44; x < W; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    if (!mission || !profile || profile.samples.length === 0) {
      // Fallback: draw simple flight altitudes from waypoints if profile hasn't loaded
      if (!mission) return;
      const locs = mission.waypoints.filter(
        (w, i) => (i > 0 || mission.waypoints.length === 1) && commandHasLocation(w.command)
      );
      if (locs.length === 0) return;
      const padL = 34;
      const padR = 18;
      const padT = 22;
      const padB = 20;
      const plotW = Math.max(10, W - padL - padR);
      const plotH = Math.max(10, H - padT - padB);
      const maxAlt = Math.max(120, ...locs.map((w) => w.alt)) * 1.15;
      const yOf = (a: number) => padT + plotH * (1 - a / maxAlt);

      ctx.strokeStyle = mission.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      locs.forEach((w, idx) => {
        const px = padL + (locs.length === 1 ? 0.5 : idx / (locs.length - 1)) * plotW;
        const py = yOf(w.alt);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      return;
    }

    const padL = 36;
    const padR = 16;
    const padT = 20;
    const padB = 20;
    const plotW = Math.max(10, W - padL - padR);
    const plotH = Math.max(10, H - padT - padB);

    const samples = profile.samples;
    const totalD = Math.max(1, profile.totalDistanceM);

    let minY = profile.minTerrainMsl - 15;
    let maxY = Math.max(profile.maxFlightMsl, profile.maxTerrainMsl + minAglWarningM) + 25;
    if (dragAltRef.current) {
      maxY = Math.max(maxY, dragAltRef.current.previewFlightMsl + 20);
      minY = Math.min(minY, dragAltRef.current.previewFlightMsl - 20);
    }
    if (maxY - minY < 40) maxY = minY + 40;

    const xOf = (d: number) => padL + (d / totalD) * plotW;
    const yOf = (elev: number) => padT + plotH * (1 - (elev - minY) / (maxY - minY));

    // Y-axis ticks
    ctx.fillStyle = "#6E8979";
    ctx.font = "9px monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const steps = 3;
    for (let i = 0; i <= steps; i++) {
      const val = minY + ((maxY - minY) * i) / steps;
      const y = yOf(val);
      ctx.fillText(`${Math.round(val)}`, padL - 5, y);
    }

    // Terrain fill
    ctx.beginPath();
    ctx.moveTo(xOf(samples[0].distanceM), H - padB);
    samples.forEach((s) => ctx.lineTo(xOf(s.distanceM), yOf(s.terrainMsl)));
    ctx.lineTo(xOf(samples[samples.length - 1].distanceM), H - padB);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padT, 0, H - padB);
    grad.addColorStop(0, "rgba(62, 125, 91, 0.34)");
    grad.addColorStop(1, "rgba(62, 125, 91, 0.04)");
    ctx.fillStyle = grad;
    ctx.fill();

    // Terrain contour line
    ctx.beginPath();
    samples.forEach((s, i) =>
      i === 0 ? ctx.moveTo(xOf(s.distanceM), yOf(s.terrainMsl)) : ctx.lineTo(xOf(s.distanceM), yOf(s.terrainMsl))
    );
    ctx.strokeStyle = "#5B9D78";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Dashed AGL clearance threshold
    if (minAglWarningM > 0) {
      ctx.beginPath();
      samples.forEach((s, i) => {
        const y = yOf(s.terrainMsl + minAglWarningM);
        if (i === 0) ctx.moveTo(xOf(s.distanceM), y);
        else ctx.lineTo(xOf(s.distanceM), y);
      });
      ctx.strokeStyle = "rgba(196, 148, 78, 0.45)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Flight trajectory line (highlighting AGL warning segments in muted rust)
    const getSampleFlightMsl = (sIdx: number): number => {
      const s = samples[sIdx];
      if (!dragAltRef.current) return s.flightMsl;
      // Smooth local interpolation when dragging a waypoint altitude
      const draggedMarker = profile.waypointMarkers.find((m) => m.seq === dragAltRef.current?.seq);
      if (!draggedMarker) return s.flightMsl;
      const mIdx = profile.waypointMarkers.indexOf(draggedMarker);
      const prevD = mIdx > 0 ? profile.waypointMarkers[mIdx - 1].distanceM : 0;
      const nextD =
        mIdx + 1 < profile.waypointMarkers.length
          ? profile.waypointMarkers[mIdx + 1].distanceM
          : totalD;
      if (s.distanceM < prevD || s.distanceM > nextD) return s.flightMsl;
      const delta = dragAltRef.current.previewFlightMsl - draggedMarker.flightMsl;
      if (s.distanceM <= draggedMarker.distanceM) {
        const span = Math.max(1, draggedMarker.distanceM - prevD);
        const w = (s.distanceM - prevD) / span;
        return s.flightMsl + delta * w;
      } else {
        const span = Math.max(1, nextD - draggedMarker.distanceM);
        const w = 1 - (s.distanceM - draggedMarker.distanceM) / span;
        return s.flightMsl + delta * w;
      }
    };

    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const fa = getSampleFlightMsl(i);
      const fb = getSampleFlightMsl(i + 1);
      const warn = fa - a.terrainMsl < minAglWarningM || fb - b.terrainMsl < minAglWarningM;
      ctx.strokeStyle = warn ? "#A8544B" : mission.color;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(xOf(a.distanceM), yOf(fa));
      ctx.lineTo(xOf(b.distanceM), yOf(fb));
      ctx.stroke();
    }

    // Numbered Waypoint Nodes
    profile.waypointMarkers.forEach((m, idx) => {
      const px = xOf(m.distanceM);
      const flt =
        dragAltRef.current?.seq === m.seq ? dragAltRef.current.previewFlightMsl : m.flightMsl;
      const py = yOf(flt);
      const warn = flt - m.terrainMsl < minAglWarningM;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#0E1511";
      ctx.fill();
      ctx.strokeStyle = warn ? "#A8544B" : mission.color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = "#C8D8CE";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), px, py + 0.5);
    });

    // Hover crosshair
    if (hoveredTrackFraction !== null) {
      const hx = padL + hoveredTrackFraction * plotW;
      ctx.strokeStyle = "rgba(111, 188, 145, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padT);
      ctx.lineTo(hx, H - padB);
      ctx.stroke();
    }
  }, [mission, profile, minAglWarningM, hoveredTrackFraction]);

  // Handle mouse hover & vertical altitude drag
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!mission || !profile || profile.waypointMarkers.length === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 36;
    const padR = 16;
    const padT = 20;
    const padB = 20;
    const plotW = Math.max(10, rect.width - padL - padR);
    const plotH = Math.max(10, rect.height - padT - padB);
    const totalD = Math.max(1, profile.totalDistanceM);
    const minY = profile.minTerrainMsl - 15;
    const maxY = Math.max(profile.maxFlightMsl, profile.maxTerrainMsl + minAglWarningM) + 25;

    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    for (const marker of profile.waypointMarkers) {
      const px = padL + (marker.distanceM / totalD) * plotW;
      const py = padT + plotH * (1 - (marker.flightMsl - minY) / Math.max(40, maxY - minY));
      if (Math.hypot(mx - px, my - py) <= 12) {
        const wp = mission.waypoints.find((w) => w.seq === marker.seq);
        if (!wp) return;
        dragAltRef.current = {
          seq: marker.seq,
          wpId: wp.id,
          previewAlt: wp.alt,
          previewFlightMsl: marker.flightMsl,
        };
        break;
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!profile || profile.samples.length === 0 || !mission) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 36;
    const padR = 16;
    const padT = 20;
    const padB = 20;
    const plotW = Math.max(10, rect.width - padL - padR);
    const plotH = Math.max(10, rect.height - padT - padB);

    if (dragAltRef.current) {
      const minY = profile.minTerrainMsl - 15;
      const maxY = Math.max(profile.maxFlightMsl, profile.maxTerrainMsl + minAglWarningM) + 25;
      const spanY = Math.max(40, maxY - minY);
      const normY = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top - padT) / plotH));
      const newFlightMsl = minY + normY * spanY;
      const marker = profile.waypointMarkers.find((m) => m.seq === dragAltRef.current?.seq);
      const wp = mission.waypoints.find((w) => w.id === dragAltRef.current?.wpId);
      if (marker && wp) {
        const delta = newFlightMsl - marker.flightMsl;
        dragAltRef.current.previewFlightMsl = newFlightMsl;
        dragAltRef.current.previewAlt = Math.max(0, Math.round(wp.alt + delta));
        setHoverInfo({
          agl: Math.round(newFlightMsl - marker.terrainMsl),
          terr: Math.round(marker.terrainMsl),
          flt: Math.round(newFlightMsl),
          mgrs: marker.mgrs,
          dist: marker.distanceM,
          warning: newFlightMsl - marker.terrainMsl < minAglWarningM,
        });
        setHoveredTrack(marker.distanceM / Math.max(1, profile.totalDistanceM), null);
      }
      return;
    }

    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / plotW));
    const idx = Math.min(
      profile.samples.length - 1,
      Math.max(0, Math.round(frac * (profile.samples.length - 1)))
    );
    const sample = profile.samples[idx];
    setHoveredTrack(frac, sample);
    setHoverInfo({
      agl: Math.round(sample.aglM),
      terr: Math.round(sample.terrainMsl),
      flt: Math.round(sample.flightMsl),
      mgrs: sample.mgrs,
      dist: sample.distanceM,
      warning: sample.warning,
    });
  };

  const handleMouseUp = () => {
    const drag = dragAltRef.current;
    if (!drag || !mission) return;
    dragAltRef.current = null;
    updateWaypoint(mission.id, drag.wpId, { alt: drag.previewAlt });
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-[#0E1511]">
      <div className="h-7 shrink-0 px-2.5 bg-[#131D17] border-b border-[#6FBC91]/18 flex items-center justify-between gap-2 font-tech text-[10px]">
        <span className="tracking-[0.12em] text-[#8FC5A6]">
          ELEVATION{loading ? " …" : ""}
        </span>

        <div className="flex items-center gap-2 text-[#7F9A8A]">
          {profile && !profile.terrainAvailable && (
            <span className="text-[#C4944E]">DEM N/A</span>
          )}
          <label className="flex items-center gap-1 cursor-pointer">
            <span>Min AGL</span>
            <input
              type="number"
              min={0}
              max={500}
              value={minAglWarningM}
              onChange={(e) => setMinAglWarningM(Number(e.target.value) || 0)}
              className="w-11 bg-[#090E0B] border border-[#6FBC91]/20 px-1 py-0.5 text-right text-[#C8D8CE] focus:outline-none"
            />
            <span>m</span>
          </label>
          <button
            onClick={() => void refreshElevationProfile()}
            title="Refresh DEM"
            className="p-0.5 text-[#7F9A8A] hover:text-[#C8D8CE] cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex-1 relative min-h-0 bg-[#0A100C]">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            if (dragAltRef.current) handleMouseUp();
            setHoveredTrack(null, null);
            setHoverInfo(null);
          }}
          className="w-full h-full block cursor-crosshair"
        />

        {hoverInfo && (
          <div className="pointer-events-none absolute top-2 right-2 bg-[#131D17]/92 border border-[#6FBC91]/28 px-2.5 py-1 bevel-sm font-tech text-[10px] text-[#C8D8CE]">
            <span className={hoverInfo.warning ? "text-[#A8544B] font-semibold" : "text-[#6FBC91]"}>
              AGL {hoverInfo.agl}m
            </span>{" "}
            · GND {hoverInfo.terr}m · FLT {hoverInfo.flt}m · {formatDistance(hoverInfo.dist)} ·{" "}
            {hoverInfo.mgrs}
          </div>
        )}
      </div>
    </div>
  );
}
