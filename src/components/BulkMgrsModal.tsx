import { useEffect, useState } from "react";
import { backend, isTauri } from "../lib/backend";
import { NIGHT_OPS_PALETTE, parseMgrsTargetsFast } from "../lib/mgrsFast";
import { useMissionStore } from "../store/useMissionStore";
import type {
  BulkMgrsMode,
  BulkTargetAction,
  MavFrame,
  Mission,
  ParsedTargetLine,
  VehicleType,
} from "../types/mission";

const SAMPLE_MGRS = `38S MB 44840 86420 120m TGT-01
38S MB 46120 87350 120m TGT-02
38S MB 43900 88410 140m TGT-03
38S MB 47550 85980 120m TGT-04`;

export function BulkMgrsModal() {
  const open = useMissionStore((s) => s.bulkMgrsOpen);
  const setBulkMgrsOpen = useMissionStore((s) => s.setBulkMgrsOpen);
  const lzs = useMissionStore((s) => s.lzs);
  const activeLzId = useMissionStore((s) => s.activeLzId);
  const precision = useMissionStore((s) => s.precision);
  const addGeneratedMissions = useMissionStore((s) => s.addGeneratedMissions);
  const setToast = useMissionStore((s) => s.setToast);

  const [text, setText] = useState(SAMPLE_MGRS);
  const [parsed, setParsed] = useState<ParsedTargetLine[]>(() => parseMgrsTargetsFast(SAMPLE_MGRS));
  const [mode, setMode] = useState<BulkMgrsMode>("separateMissions");
  const [lzId, setLzId] = useState<string>(activeLzId ?? lzs[0]?.id ?? "");
  const [vehicleType, setVehicleType] = useState<VehicleType>("vtol");
  const [cruiseAlt, setCruiseAlt] = useState(120);
  const [cruiseFrame, setCruiseFrame] = useState<MavFrame>(10);
  const [takeoffAlt, setTakeoffAlt] = useState(50);
  const [targetAction, setTargetAction] = useState<BulkTargetAction>("loiterTime");
  const [targetParam1, setTargetParam1] = useState(30);
  const [targetParam3, setTargetParam3] = useState(80);
  const [autoInsertTakeoffLand, setAutoInsertTakeoffLand] = useState(true);
  const [baseName, setBaseName] = useState("Sortie");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && !lzId && lzs[0]) {
      setLzId(activeLzId ?? lzs[0].id);
    }
  }, [open, lzId, activeLzId, lzs]);

  useEffect(() => {
    let cancelled = false;
    void backend.parseMgrsTargets(text).then((res) => {
      if (!cancelled) setParsed(res);
    });
    return () => {
      cancelled = true;
    };
  }, [text]);

  if (!open) return null;

  const validLines = parsed.filter((l) => l.valid);
  const invalidLines = parsed.filter((l) => !l.valid);
  const selectedLz = lzs.find((l) => l.id === lzId) ?? null;

  const handleGenerate = async () => {
    if (validLines.length === 0) return;
    setBusy(true);
    try {
      let missions: Mission[];
      if (isTauri()) {
        missions = await backend.generateBulkMgrsMissions({
          lines: parsed,
          mode,
          lz: selectedLz,
          vehicleType,
          cruiseAlt,
          cruiseFrame,
          takeoffAlt,
          targetAction,
          targetParam1,
          targetParam3,
          autoInsertTakeoffLand,
          precision,
          baseName: baseName.trim() || "Sortie",
          colors: NIGHT_OPS_PALETTE,
        });
      } else {
        throw new Error("Tauri backend unavailable");
      }
      addGeneratedMissions(missions);
      setBulkMgrsOpen(false);
    } catch (e) {
      setToast(String(e));
    } finally {
      setBusy(false);
    }
  };

  const countOut = mode === "singleRoute" ? 1 : validLines.length;

  return (
    <div className="fixed inset-0 z-50 bg-[#050806]/75 backdrop-blur-xs flex items-center justify-center p-6">
      <div className="w-full max-w-[740px] bg-[#0E1511] border border-[#6FBC91]/40 bevel shadow-2xl p-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-[#6FBC91]/20">
          <h2 className="font-tech text-xs font-semibold tracking-[0.14em] text-[#9ACBB0] uppercase">
            MGRS Batch
          </h2>
          <button
            onClick={() => setBulkMgrsOpen(false)}
            className="bevel-sm px-2 py-0.5 bg-[#131D17] hover:bg-[#18251E] border border-[#6FBC91]/25 font-tech text-[#9BB4A5] cursor-pointer"
          >
            ×
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 my-3 font-tech text-[11px]">
          <button
            onClick={() => setMode("singleRoute")}
            className={`bevel-sm py-1.5 px-3 cursor-pointer ${
              mode === "singleRoute"
                ? "bg-[#3E7D5B] text-[#E2F0E8] font-semibold"
                : "bg-[#131D17] border border-[#6FBC91]/20 text-[#9BB4A5]"
            }`}
          >
            Single Route
          </button>
          <button
            onClick={() => setMode("separateMissions")}
            className={`bevel-sm py-1.5 px-3 cursor-pointer ${
              mode === "separateMissions"
                ? "bg-[#3E7D5B] text-[#E2F0E8] font-semibold"
                : "bg-[#131D17] border border-[#6FBC91]/20 text-[#9BB4A5]"
            }`}
          >
            Per Target
          </button>
        </div>

        <div className="grid grid-cols-12 gap-4">
          {/* Left: MGRS Lines */}
          <div className="col-span-6 flex flex-col">
            <div className="flex items-center justify-between mb-1.5 font-tech text-[10px]">
              <span className="text-[#7F9A8A]">MGRS</span>
              <div className="flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 bg-[#18251E] border border-[#6FBC91]/30 text-[#8FD1AB]">
                  {validLines.length} valid
                </span>
                {invalidLines.length > 0 && (
                  <span className="px-1.5 py-0.5 bg-[#2A1513] border border-[#A8544B]/45 text-[#A8544B]">
                    {invalidLines.length} invalid
                  </span>
                )}
              </div>
            </div>
            <textarea
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
              className="w-full bg-[#090E0B] border border-[#6FBC91]/25 p-2.5 font-tech text-[12px] text-[#C8D8CE] focus:outline-none focus:border-[#6FBC91] resize-none"
            />
            {invalidLines.length > 0 && (
              <div className="mt-1.5 max-h-14 overflow-y-auto font-tech text-[10px] text-[#A8544B] space-y-0.5">
                {invalidLines.map((l) => (
                  <div key={l.lineNumber}>
                    L{l.lineNumber}: {l.raw}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Parameters */}
          <div className="col-span-6 space-y-2 font-tech text-[11px]">
            <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20 flex items-center justify-between gap-2">
              <span className="text-[10px] text-[#7F9A8A]">LZ</span>
              <select
                value={lzId}
                onChange={(e) => setLzId(e.target.value)}
                className="flex-1 bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-1 text-[#C8D8CE] focus:outline-none cursor-pointer"
              >
                <option value="">None</option>
                {lzs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.mgrs})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
                <div className="text-[10px] text-[#7F9A8A] mb-1">Vehicle</div>
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                  className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-1 text-[#8FD1AB] focus:outline-none cursor-pointer"
                >
                  <option value="copter">Copter</option>
                  <option value="plane">Plane</option>
                  <option value="vtol">VTOL</option>
                </select>
              </div>

              <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
                <div className="text-[10px] text-[#7F9A8A] mb-1">Prefix</div>
                <input
                  value={baseName}
                  onChange={(e) => setBaseName(e.target.value)}
                  className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-1 text-[#C8D8CE] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
                <div className="text-[10px] text-[#7F9A8A] mb-1">Cruise Alt</div>
                <div className="flex gap-1">
                  <input
                    type="number"
                    value={cruiseAlt}
                    onChange={(e) => setCruiseAlt(Number(e.target.value) || 0)}
                    className="w-16 bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-1 text-[#C8D8CE] focus:outline-none"
                  />
                  <select
                    value={cruiseFrame}
                    onChange={(e) => setCruiseFrame(Number(e.target.value) as MavFrame)}
                    className="flex-1 bg-[#090E0B] border border-[#6FBC91]/20 px-1 py-1 text-[#9BB4A5] focus:outline-none cursor-pointer"
                  >
                    <option value={3}>REL</option>
                    <option value={0}>MSL</option>
                    <option value={10}>TERR</option>
                  </select>
                </div>
              </div>

              <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
                <div className="text-[10px] text-[#7F9A8A] mb-1">Takeoff Alt (REL)</div>
                <input
                  type="number"
                  value={takeoffAlt}
                  onChange={(e) => setTakeoffAlt(Number(e.target.value) || 0)}
                  className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-1 text-[#C8D8CE] focus:outline-none"
                />
              </div>
            </div>

            <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
              <div className="text-[10px] text-[#7F9A8A] mb-1">Target Action</div>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={targetAction}
                  onChange={(e) => setTargetAction(e.target.value as BulkTargetAction)}
                  className="col-span-2 bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-1 text-[#8DC3CF] focus:outline-none cursor-pointer"
                >
                  <option value="waypoint">WAYPOINT</option>
                  <option value="splineWaypoint">SPLINE_WAYPOINT</option>
                  <option value="loiterTime">LOITER_TIME</option>
                  <option value="loiterTurns">LOITER_TURNS</option>
                  <option value="digicam">DIGICAM</option>
                </select>
                {(targetAction === "loiterTime" || targetAction === "loiterTurns") && (
                  <input
                    type="number"
                    value={targetParam1}
                    onChange={(e) => setTargetParam1(Number(e.target.value) || 0)}
                    title={targetAction === "loiterTime" ? "Seconds" : "Turns"}
                    className="bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-1 text-right text-[#C8D8CE] focus:outline-none"
                  />
                )}
              </div>
              {(targetAction === "loiterTime" || targetAction === "loiterTurns") && (
                <div className="mt-1.5 flex items-center justify-between text-[10px]">
                  <span className="text-[#7F9A8A]">Loiter Radius (m)</span>
                  <input
                    type="number"
                    value={targetParam3}
                    onChange={(e) => setTargetParam3(Number(e.target.value) || 0)}
                    className="w-20 bg-[#090E0B] border border-[#6FBC91]/20 px-1.5 py-0.5 text-right text-[#C8D8CE] focus:outline-none"
                  />
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-[11px] text-[#9BB4A5] cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={autoInsertTakeoffLand}
                onChange={(e) => setAutoInsertTakeoffLand(e.target.checked)}
                className="accent-[#6FBC91]"
              />
              Auto Takeoff / Land at LZ
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[#6FBC91]/18 font-tech text-[11px]">
          <button
            onClick={() => setBulkMgrsOpen(false)}
            className="bevel-sm px-4 py-1.5 bg-[#131D17] border border-[#6FBC91]/25 text-[#9BB4A5] cursor-pointer"
          >
            Cancel
          </button>
          <button
            disabled={busy || validLines.length === 0}
            onClick={() => void handleGenerate()}
            className="bevel-sm px-5 py-1.5 bg-[#3E7D5B] hover:bg-[#498F6A] disabled:opacity-40 text-[#E2F0E8] font-semibold cursor-pointer"
          >
            Generate ({countOut})
          </button>
        </div>
      </div>
    </div>
  );
}
