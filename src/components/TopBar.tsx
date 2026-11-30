import { useEffect, useRef } from "react";
import {
  Database,
  Download,
  FilePlus2,
  Grid,
  ListChecks,
  Redo2,
  Undo2,
  Upload,
} from "lucide-react";
import type { BasemapStyle } from "../lib/backend";
import { useMissionStore } from "../store/useMissionStore";
import type { MgrsPrecision } from "../types/mission";

export function TopBar() {
  const fpsRef = useRef<HTMLSpanElement>(null);

  const missions = useMissionStore((s) => s.missions);
  const activeMissionId = useMissionStore((s) => s.activeMissionId);
  const basemap = useMissionStore((s) => s.basemap);
  const mapDimPct = useMissionStore((s) => s.mapDimPct);
  const precision = useMissionStore((s) => s.precision);
  const canUndo = useMissionStore((s) => s.past.length > 0);
  const canRedo = useMissionStore((s) => s.future.length > 0);

  const importWaypoints = useMissionStore((s) => s.importWaypoints);
  const exportMission = useMissionStore((s) => s.exportMission);
  const exportBulkMissions = useMissionStore((s) => s.exportBulkMissions);
  const setBulkMgrsOpen = useMissionStore((s) => s.setBulkMgrsOpen);
  const setAutoWpOpen = useMissionStore((s) => s.setAutoWpOpen);
  const setCacheModalOpen = useMissionStore((s) => s.setCacheModalOpen);
  const setBasemap = useMissionStore((s) => s.setBasemap);
  const setMapDimPct = useMissionStore((s) => s.setMapDimPct);
  const setPrecision = useMissionStore((s) => s.setPrecision);
  const undo = useMissionStore((s) => s.undo);
  const redo = useMissionStore((s) => s.redo);

  // Live rAF FPS readout updated via ref (zero React re-renders)
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - last;
      if (elapsed >= 500) {
        const fps = Math.round((frames * 1000) / elapsed);
        if (fpsRef.current) fpsRef.current.textContent = `${fps}fps`;
        frames = 0;
        last = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const cyclePrecision = () => {
    const next: MgrsPrecision = precision === 5 ? 4 : precision === 4 ? 3 : 5;
    setPrecision(next);
  };

  const precLabel = precision === 5 ? "10d" : precision === 4 ? "8d" : "6d";

  return (
    <header className="h-10 shrink-0 bg-[#0E1511] border-b border-[#6FBC91]/20 px-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 bevel-sm bg-[#131D17] border border-[#6FBC91]/35 flex items-center justify-center">
          <svg
            viewBox="0 0 24 24"
            className="w-3.5 h-3.5 text-[#6FBC91]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <circle cx="12" cy="12" r="8" strokeDasharray="3 2" />
            <polygon points="12,5 14.5,14 12,12 9.5,14" fill="currentColor" />
          </svg>
        </div>
        <span className="font-tech text-[13px] font-semibold tracking-[0.18em] text-[#9ACBB0]">
          MISSIOND
        </span>

        <div className="h-5 w-px bg-[#6FBC91]/18 mx-1" />

        <button
          onClick={() => void importWaypoints()}
          className="bevel-sm px-2.5 py-1 bg-[#131D17] hover:bg-[#18251E] border border-[#6FBC91]/25 font-tech text-[11px] text-[#C8D8CE] flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3 h-3 text-[#6FBC91]" />
          Import
        </button>

        <button
          onClick={() => setBulkMgrsOpen(true)}
          className="bevel-sm px-2.5 py-1 bg-[#131D17] hover:bg-[#18251E] border border-[#5FA8B8]/35 font-tech text-[11px] text-[#8DC3CF] flex items-center gap-1.5 cursor-pointer"
        >
          <ListChecks className="w-3 h-3" />
          MGRS Batch
        </button>

        <button
          onClick={() => setAutoWpOpen(true)}
          className="bevel-sm px-2.5 py-1 bg-[#131D17] hover:bg-[#18251E] border border-[#6FBC91]/25 font-tech text-[11px] text-[#C8D8CE] flex items-center gap-1.5 cursor-pointer"
        >
          <Grid className="w-3 h-3 text-[#B86D88]" />
          Auto WP
        </button>

        {activeMissionId && (
          <button
            onClick={() => void exportMission(activeMissionId)}
            className="bevel-sm px-2.5 py-1 bg-[#131D17] hover:bg-[#18251E] border border-[#6FBC91]/25 font-tech text-[11px] text-[#C8D8CE] flex items-center gap-1.5 cursor-pointer"
          >
            <FilePlus2 className="w-3 h-3 text-[#6FBC91]" />
            Export
          </button>
        )}

        <button
          onClick={() => void exportBulkMissions()}
          disabled={missions.length === 0}
          className="bevel-sm px-3 py-1 bg-[#3E7D5B] hover:bg-[#498F6A] disabled:opacity-40 text-[#E2F0E8] font-tech font-semibold text-[11px] flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          Export All ({missions.length})
        </button>
      </div>

      <div className="flex items-center gap-1.5 font-tech text-[11px]">
        <button
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Cmd/Ctrl+Z)"
          className="bevel-sm p-1.5 bg-[#131D17] hover:bg-[#18251E] disabled:opacity-30 border border-[#6FBC91]/20 text-[#9BB4A5] cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Cmd/Ctrl+Shift+Z)"
          className="bevel-sm p-1.5 bg-[#131D17] hover:bg-[#18251E] disabled:opacity-30 border border-[#6FBC91]/20 text-[#9BB4A5] cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <label className="bevel-sm px-2 py-1 bg-[#131D17] border border-[#6FBC91]/20 text-[#9BB4A5] flex items-center gap-2 cursor-pointer">
          <span className="text-[10px]">Dim {mapDimPct}%</span>
          <input
            type="range"
            min={35}
            max={100}
            value={mapDimPct}
            onChange={(e) => setMapDimPct(Number(e.target.value))}
            className="w-14 accent-[#6FBC91] cursor-pointer"
          />
        </label>

        <select
          value={basemap}
          onChange={(e) => setBasemap(e.target.value as BasemapStyle)}
          className="bevel-sm px-2 py-1 bg-[#131D17] border border-[#6FBC91]/22 text-[#9BB4A5] focus:outline-none cursor-pointer"
        >
          <option value="imagery">Esri Sat</option>
          <option value="topo">Esri Topo</option>
          <option value="street">Esri Street</option>
        </select>

        <button
          onClick={cyclePrecision}
          title="MGRS Precision"
          className="bevel-sm px-2 py-1 bg-[#131D17] hover:bg-[#18251E] border border-[#6FBC91]/22 text-[#C8D8CE] cursor-pointer"
        >
          {precLabel}
        </button>

        <button
          onClick={() => setCacheModalOpen(true)}
          title="Tile & DEM Cache"
          className="bevel-sm px-2 py-1 bg-[#131D17] hover:bg-[#18251E] border border-[#6FBC91]/20 text-[#9BB4A5] flex items-center gap-1 cursor-pointer"
        >
          <Database className="w-3 h-3 text-[#6FBC91]" />
          Cache
        </button>

        <span
          ref={fpsRef}
          className="px-2 py-1 text-[#7F9A8A] border border-[#6FBC91]/18 bg-[#090E0B] min-w-[46px] text-center"
        >
          60fps
        </span>
      </div>
    </header>
  );
}
