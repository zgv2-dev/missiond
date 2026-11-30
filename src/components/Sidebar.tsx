import { useState } from "react";
import {
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Lock,
  Maximize2,
  Plus,
  Trash2,
  Unlock,
} from "lucide-react";
import { commandHasLocation } from "../lib/mavCommands";
import {
  formatDistance,
  haversineDistanceM,
  mgrsToLatlonFast,
  NIGHT_OPS_PALETTE,
} from "../lib/mgrsFast";
import { useMissionStore } from "../store/useMissionStore";
import type { LandingZone, Mission, VehicleType } from "../types/mission";

function LzCard({ lz }: { lz: LandingZone }) {
  const activeLzId = useMissionStore((s) => s.activeLzId);
  const setActiveLz = useMissionStore((s) => s.setActiveLz);
  const updateLzFromMgrs = useMissionStore((s) => s.updateLzFromMgrs);
  const renameLz = useMissionStore((s) => s.renameLz);
  const flyTo = useMissionStore((s) => s.flyTo);
  const deleteLz = useMissionStore((s) => s.deleteLz);

  const [editingMgrs, setEditingMgrs] = useState(false);
  const [mgrsDraft, setMgrsDraft] = useState(lz.mgrs);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(lz.name);

  const active = lz.id === activeLzId;

  const commitMgrs = async () => {
    setEditingMgrs(false);
    if (mgrsDraft.trim() !== lz.mgrs) {
      const ok = await updateLzFromMgrs(lz.id, mgrsDraft);
      if (!ok) setMgrsDraft(lz.mgrs);
    }
  };

  const commitName = () => {
    setEditingName(false);
    if (nameDraft.trim()) renameLz(lz.id, nameDraft.trim());
    else setNameDraft(lz.name);
  };

  return (
    <div
      onClick={() => setActiveLz(lz.id)}
      className={`p-2 bevel-sm cursor-pointer transition ${
        active
          ? "bg-[#18251E] matte-border-active"
          : "bg-[#101914] matte-border hover:bg-[#16221B]"
      }`}
    >
      <div className="flex items-center justify-between gap-1 font-tech">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              active ? "bg-[#6FBC91]" : "bg-[#5C7C6B]"
            }`}
          />
          {editingName ? (
            <input
              autoFocus
              value={nameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => e.key === "Enter" && commitName()}
              className="bg-[#090E0B] border border-[#6FBC91]/40 px-1 text-[11px] text-[#C8D8CE] w-24 focus:outline-none"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                setNameDraft(lz.name);
                setEditingName(true);
              }}
              className={`text-[11px] font-semibold truncate ${
                active ? "text-[#8FD1AB]" : "text-[#A7BDB0]"
              }`}
            >
              {lz.name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {lz.elevationMsl !== null && (
            <span className="text-[10px] text-[#7F9A8A]">{lz.elevationMsl}m</span>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              flyTo(lz.lat, lz.lon, 14);
            }}
            title="Center"
            className="p-0.5 text-[#7F9A8A] hover:text-[#C8D8CE] cursor-pointer"
          >
            <Crosshair className="w-3 h-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              deleteLz(lz.id);
            }}
            title="Delete LZ"
            className="p-0.5 text-[#7F9A8A] hover:text-[#A8544B] cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {editingMgrs ? (
        <input
          autoFocus
          value={mgrsDraft}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setMgrsDraft(e.target.value)}
          onBlur={() => void commitMgrs()}
          onKeyDown={(e) => e.key === "Enter" && void commitMgrs()}
          className="mt-1 w-full bg-[#090E0B] border border-[#6FBC91]/50 px-1.5 py-0.5 font-tech text-[11px] text-[#C8D8CE] focus:outline-none"
        />
      ) : (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setMgrsDraft(lz.mgrs);
            setEditingMgrs(true);
          }}
          title="Click to edit MGRS"
          className="font-tech text-[11px] text-[#C8D8CE] mt-1 hover:text-[#8FD1AB]"
        >
          {lz.mgrs}
        </div>
      )}
    </div>
  );
}

function MissionCard({ mission }: { mission: Mission }) {
  const activeMissionId = useMissionStore((s) => s.activeMissionId);
  const lzs = useMissionStore((s) => s.lzs);
  const setActiveMission = useMissionStore((s) => s.setActiveMission);
  const toggleMissionVisibility = useMissionStore((s) => s.toggleMissionVisibility);
  const renameMission = useMissionStore((s) => s.renameMission);
  const recolorMission = useMissionStore((s) => s.recolorMission);
  const setMissionVehicle = useMissionStore((s) => s.setMissionVehicle);
  const bindMissionToLz = useMissionStore((s) => s.bindMissionToLz);
  const toggleMissionLzAutoSnap = useMissionStore((s) => s.toggleMissionLzAutoSnap);
  const duplicateMission = useMissionStore((s) => s.duplicateMission);
  const deleteMission = useMissionStore((s) => s.deleteMission);
  const fitMissionBounds = useMissionStore((s) => s.fitMissionBounds);
  const exportMission = useMissionStore((s) => s.exportMission);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(mission.name);

  const active = mission.id === activeMissionId;

  // Calculate quick distance
  const locWps = mission.waypoints.filter(
    (w, i) =>
      (i > 0 || mission.waypoints.length === 1) &&
      commandHasLocation(w.command) &&
      (Math.abs(w.lat) > 1e-6 || Math.abs(w.lon) > 1e-6)
  );
  let distM = 0;
  for (let i = 0; i < locWps.length - 1; i++) {
    distM += haversineDistanceM(
      locWps[i].lat,
      locWps[i].lon,
      locWps[i + 1].lat,
      locWps[i + 1].lon
    );
  }

  const cycleColor = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = NIGHT_OPS_PALETTE.indexOf(mission.color);
    const next = NIGHT_OPS_PALETTE[(idx + 1) % NIGHT_OPS_PALETTE.length];
    recolorMission(mission.id, next);
  };

  const commitName = () => {
    setEditingName(false);
    if (nameDraft.trim()) renameMission(mission.id, nameDraft.trim());
    else setNameDraft(mission.name);
  };

  return (
    <div
      onClick={() => setActiveMission(mission.id)}
      className={`p-2 bevel-sm cursor-pointer transition ${
        active
          ? "bg-[#18251E] matte-border-active"
          : "bg-[#101914] matte-border hover:bg-[#16221B]"
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={cycleColor}
            title="Cycle color"
            className="w-2.5 h-2.5 rounded-full shrink-0 cursor-pointer"
            style={{ backgroundColor: mission.color }}
          />
          {editingName ? (
            <input
              autoFocus
              value={nameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => e.key === "Enter" && commitName()}
              className="bg-[#090E0B] border border-[#6FBC91]/45 px-1 font-tech text-[11px] text-[#C8D8CE] w-28 focus:outline-none"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                setNameDraft(mission.name);
                setEditingName(true);
              }}
              className="font-tech font-semibold text-[11px] truncate"
              style={{ color: mission.color }}
            >
              {mission.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleMissionVisibility(mission.id);
            }}
            title="Visibility"
            className="p-0.5 text-[#7F9A8A] hover:text-[#C8D8CE] cursor-pointer"
          >
            {mission.visible ? (
              <Eye className="w-3 h-3" />
            ) : (
              <EyeOff className="w-3 h-3 opacity-45" />
            )}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              fitMissionBounds(mission.id);
            }}
            title="Fit"
            className="p-0.5 text-[#7F9A8A] hover:text-[#C8D8CE] cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              void exportMission(mission.id);
            }}
            title="Export .waypoints"
            className="p-0.5 text-[#7F9A8A] hover:text-[#8FD1AB] cursor-pointer"
          >
            <Download className="w-3 h-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              duplicateMission(mission.id);
            }}
            title="Duplicate"
            className="p-0.5 text-[#7F9A8A] hover:text-[#C8D8CE] cursor-pointer"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              deleteMission(mission.id);
            }}
            title="Delete"
            className="p-0.5 text-[#7F9A8A] hover:text-[#A8544B] cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-1 font-tech text-[10px] text-[#8EA999]">
        <select
          value={mission.vehicleType}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setMissionVehicle(mission.id, e.target.value as VehicleType)}
          className="bg-[#090E0B] border border-[#6FBC91]/20 px-1 py-0.5 text-[10px] text-[#9BB4A5] focus:outline-none cursor-pointer"
        >
          <option value="copter">COPTER</option>
          <option value="plane">PLANE</option>
          <option value="vtol">VTOL</option>
        </select>

        <span>
          {mission.waypoints.length}WPs · {formatDistance(distM)}
        </span>
      </div>

      <div className="mt-1 flex items-center justify-between gap-1 font-tech text-[10px]">
        <select
          value={mission.boundLzId ?? ""}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) =>
            bindMissionToLz(mission.id, e.target.value ? e.target.value : null)
          }
          className="flex-1 bg-[#090E0B] border border-[#6FBC91]/20 px-1 py-0.5 text-[10px] text-[#9BB4A5] focus:outline-none cursor-pointer"
        >
          <option value="">No LZ</option>
          {lzs.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        {mission.boundLzId && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleMissionLzAutoSnap(mission.id);
            }}
            title="LZ Auto-Snap"
            className={`px-1.5 py-0.5 border flex items-center gap-1 cursor-pointer ${
              mission.lzAutoSnap
                ? "bg-[#3E7D5B]/35 border-[#6FBC91]/45 text-[#8FD1AB]"
                : "bg-[#090E0B] border-[#6FBC91]/20 text-[#7F9A8A]"
            }`}
          >
            {mission.lzAutoSnap ? (
              <Lock className="w-2.5 h-2.5" />
            ) : (
              <Unlock className="w-2.5 h-2.5" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  const lzs = useMissionStore((s) => s.lzs);
  const missions = useMissionStore((s) => s.missions);
  const layers = useMissionStore((s) => s.layers);
  const geofences = useMissionStore((s) => s.geofences);
  const rallyPoints = useMissionStore((s) => s.rallyPoints);

  const addLzFromMgrs = useMissionStore((s) => s.addLzFromMgrs);
  const setTool = useMissionStore((s) => s.setTool);
  const createMission = useMissionStore((s) => s.createMission);
  const toggleLayer = useMissionStore((s) => s.toggleLayer);
  const deleteGeofence = useMissionStore((s) => s.deleteGeofence);
  const deleteRallyPoint = useMissionStore((s) => s.deleteRallyPoint);

  const [addingLz, setAddingLz] = useState(false);
  const [newLzName, setNewLzName] = useState("");
  const [newLzMgrs, setNewLzMgrs] = useState("");
  const [lzSubmitting, setLzSubmitting] = useState(false);

  const openAddLzForm = () => {
    const labels = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT"];
    setNewLzName(`LZ ${labels[lzs.length] || lzs.length + 1}`);
    setNewLzMgrs("");
    setAddingLz(true);
  };

  const isMgrsValid = (() => {
    if (!newLzMgrs.trim()) return null;
    try {
      const pt = mgrsToLatlonFast(newLzMgrs);
      return pt.precision >= 1;
    } catch {
      return false;
    }
  })();

  const handleSubmitNewLz = async () => {
    if (!newLzMgrs.trim() || lzSubmitting) return;
    setLzSubmitting(true);
    const ok = await addLzFromMgrs(newLzName, newLzMgrs);
    setLzSubmitting(false);
    if (ok) {
      setAddingLz(false);
      setNewLzMgrs("");
    }
  };

  const layerItems: Array<{ key: keyof typeof layers; label: string }> = [
    { key: "mgrsGrid", label: "MGRS Grid" },
    { key: "geofence", label: "Geofence" },
    { key: "rally", label: "Rally" },
    { key: "survey", label: "Survey" },
    { key: "hybridLabels", label: "Labels" },
  ];

  return (
    <aside className="w-[264px] shrink-0 bg-[#0E1511] border-r border-[#6FBC91]/20 flex flex-col p-2.5 gap-2.5 overflow-y-auto">
      {/* LZ */}
      <section className="bg-[#131D17] matte-border p-2.5 bevel">
        <div className="flex items-center justify-between mb-2 font-tech text-[10px] tracking-[0.14em] text-[#7F9A8A] uppercase">
          <span>LZ ({lzs.length})</span>
        </div>
        <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
          {lzs.map((lz) => (
            <LzCard key={lz.id} lz={lz} />
          ))}
        </div>

        {addingLz ? (
          <div
            onKeyDown={(e) => {
              if (e.key === "Escape") setAddingLz(false);
              if (e.key === "Enter") void handleSubmitNewLz();
            }}
            className="mt-2 p-2 bg-[#0E1511] border border-[#6FBC91]/30 bevel-sm space-y-1.5 font-tech text-[11px]"
          >
            <input
              value={newLzName}
              onChange={(e) => setNewLzName(e.target.value)}
              placeholder="Name"
              className="w-full bg-[#090E0B] border border-[#6FBC91]/25 px-1.5 py-1 text-[11px] text-[#C8D8CE] focus:outline-none focus:border-[#6FBC91]"
            />
            <input
              autoFocus
              value={newLzMgrs}
              onChange={(e) => setNewLzMgrs(e.target.value)}
              placeholder="30U WC 84774 00574"
              spellCheck={false}
              className={`w-full bg-[#090E0B] border px-1.5 py-1 text-[11px] text-[#C8D8CE] focus:outline-none ${
                isMgrsValid === false
                  ? "border-[#A8544B]"
                  : isMgrsValid === true
                  ? "border-[#6FBC91]/60"
                  : "border-[#6FBC91]/25 focus:border-[#6FBC91]"
              }`}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setAddingLz(false)}
                className="bevel-sm py-1 bg-[#131D17] border border-[#6FBC91]/20 text-[10px] text-[#7F9A8A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={lzSubmitting || isMgrsValid !== true}
                onClick={() => void handleSubmitNewLz()}
                className="bevel-sm py-1 bg-[#3E7D5B] hover:bg-[#498F6A] disabled:opacity-40 text-[10px] text-[#E2F0E8] font-semibold cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 mt-2">
            <button
              onClick={openAddLzForm}
              className="bevel-sm py-1 bg-[#18251E] hover:bg-[#1F2F26] border border-[#6FBC91]/25 font-tech text-[10px] text-[#A4C7B3] cursor-pointer"
            >
              + Add
            </button>
            <button
              onClick={() => setTool("lz")}
              className="bevel-sm py-1 bg-[#18251E] hover:bg-[#1F2F26] border border-[#6FBC91]/25 font-tech text-[10px] text-[#A4C7B3] cursor-pointer"
            >
              Pick
            </button>
          </div>
        )}
      </section>

      {/* MISSIONS */}
      <section className="bg-[#131D17] matte-border p-2.5 bevel flex-1 flex flex-col min-h-[160px]">
        <div className="flex items-center justify-between mb-2">
          <span className="font-tech text-[10px] tracking-[0.14em] text-[#7F9A8A] uppercase">
            Missions ({missions.length})
          </span>
          <button
            onClick={() => createMission()}
            title="New Mission"
            className="p-0.5 bg-[#18251E] hover:bg-[#233329] border border-[#6FBC91]/25 text-[#8FD1AB] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
        <div className="space-y-1.5 flex-1 overflow-y-auto pr-0.5">
          {missions.map((m) => (
            <MissionCard key={m.id} mission={m} />
          ))}
        </div>
      </section>

      {/* LAYERS */}
      <section className="bg-[#131D17] matte-border p-2.5 bevel">
        <div className="font-tech text-[10px] tracking-[0.14em] text-[#7F9A8A] uppercase mb-2">
          Layers
        </div>
        <div className="space-y-1.5 font-tech text-[11px]">
          {layerItems.map(({ key, label }) => {
            const on = layers[key];
            return (
              <button
                key={key}
                onClick={() => toggleLayer(key)}
                className="w-full flex items-center justify-between py-0.5 text-left cursor-pointer"
              >
                <span className={on ? "text-[#B9CFC2]" : "text-[#5E7668]"}>
                  {label}
                </span>
                <span
                  className={`w-7 h-3.5 rounded-full p-0.5 transition flex items-center ${
                    on
                      ? "bg-[#3E7D5B]/55 border border-[#6FBC91]/60 justify-end"
                      : "bg-[#090E0B] border border-[#6FBC91]/20 justify-start"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      on ? "bg-[#9ACBB0]" : "bg-[#4E6457]"
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>

        {(geofences.length > 0 || rallyPoints.length > 0) && (
          <div className="mt-2 pt-2 border-t border-[#6FBC91]/15 space-y-1 font-tech text-[10px] max-h-24 overflow-y-auto">
            {geofences.map((g) => (
              <div key={g.id} className="flex items-center justify-between text-[#A8544B]">
                <span className="truncate">{g.name}</span>
                <button
                  onClick={() => deleteGeofence(g.id)}
                  className="text-[#7F9A8A] hover:text-[#A8544B] cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
            {rallyPoints.map((r) => (
              <div key={r.id} className="flex items-center justify-between text-[#C4944E]">
                <span className="truncate">
                  {r.name} · {r.mgrs}
                </span>
                <button
                  onClick={() => deleteRallyPoint(r.id)}
                  className="text-[#7F9A8A] hover:text-[#A8544B] cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
