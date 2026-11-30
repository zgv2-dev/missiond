import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, Lock, Plus, RefreshCw, Repeat, Trash2 } from "lucide-react";
import { commandHasLocation, getMavCmdDef } from "../lib/mavCommands";
import { formatDistance, formatDuration, haversineDistanceM } from "../lib/mgrsFast";
import { useMissionStore } from "../store/useMissionStore";
import type { MavCommandDef, MavFrame, Waypoint } from "../types/mission";

function MgrsCell({
  wp,
  missionId,
}: {
  wp: Waypoint;
  missionId: string;
}) {
  const updateWaypointFromMgrs = useMissionStore((s) => s.updateWaypointFromMgrs);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(wp.mgrs);

  const hasLoc = wp.seq === 0 || commandHasLocation(wp.command);
  if (!hasLoc) return <span className="text-[#5E7668]">—</span>;

  if (wp.lzLocked) {
    return <span className="text-[#8FD1AB]">{wp.mgrs}</span>;
  }

  const commit = async () => {
    setEditing(false);
    if (draft.trim() !== wp.mgrs) {
      const ok = await updateWaypointFromMgrs(missionId, wp.id, draft);
      if (!ok) setDraft(wp.mgrs);
    }
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => e.key === "Enter" && void commit()}
        className="w-full bg-[#090E0B] border border-[#6FBC91]/50 px-1 py-0.5 text-[11px] text-[#C8D8CE] focus:outline-none"
      />
    );
  }

  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        setDraft(wp.mgrs);
        setEditing(true);
      }}
      className="text-[#C8D8CE] hover:text-[#8FD1AB] cursor-text"
    >
      {wp.mgrs}
    </span>
  );
}

export function WaypointTable() {
  const parentRef = useRef<HTMLDivElement>(null);

  const missions = useMissionStore((s) => s.missions);
  const activeMissionId = useMissionStore((s) => s.activeMissionId);
  const selectedWaypointId = useMissionStore((s) => s.selectedWaypointId);
  const lzs = useMissionStore((s) => s.lzs);
  const mavCommands = useMissionStore((s) => s.mavCommands);

  const selectWaypoint = useMissionStore((s) => s.selectWaypoint);
  const updateWaypoint = useMissionStore((s) => s.updateWaypoint);
  const moveWaypointOrder = useMissionStore((s) => s.moveWaypointOrder);
  const insertWaypointBelow = useMissionStore((s) => s.insertWaypointBelow);
  const deleteWaypoint = useMissionStore((s) => s.deleteWaypoint);
  const reverseActiveMission = useMissionStore((s) => s.reverseActiveMission);
  const clearActiveMissionWaypoints = useMissionStore((s) => s.clearActiveMissionWaypoints);
  const syncActiveMissionToLz = useMissionStore((s) => s.syncActiveMissionToLz);
  const setTool = useMissionStore((s) => s.setTool);

  const mission = missions.find((m) => m.id === activeMissionId) ?? null;
  const boundLz = mission?.boundLzId
    ? lzs.find((l) => l.id === mission.boundLzId) ?? null
    : null;

  const groupedCmds = useMemo(() => {
    const groups: Record<string, MavCommandDef[]> = {
      nav: [],
      do: [],
      condition: [],
      fence: [],
      rally: [],
    };
    mavCommands.forEach((c) => {
      groups[c.category]?.push(c);
    });
    return groups;
  }, [mavCommands]);

  const stats = useMemo(() => {
    if (!mission) return { dist: 0, time: 0 };
    const locs = mission.waypoints.filter(
      (w, i) =>
        (i > 0 || mission.waypoints.length === 1) &&
        commandHasLocation(w.command) &&
        (Math.abs(w.lat) > 1e-6 || Math.abs(w.lon) > 1e-6)
    );
    let dist = 0;
    for (let i = 0; i < locs.length - 1; i++) {
      dist += haversineDistanceM(locs[i].lat, locs[i].lon, locs[i + 1].lat, locs[i + 1].lon);
    }
    const loiter = mission.waypoints
      .filter((w) => w.command === 19)
      .reduce((acc, w) => acc + Math.max(0, w.param1), 0);
    return {
      dist,
      time: dist / Math.max(1, mission.cruiseSpeedMs) + loiter,
    };
  }, [mission]);

  const selectedWp = mission?.waypoints.find((w) => w.id === selectedWaypointId) ?? null;
  const selectedDef = selectedWp ? getMavCmdDef(selectedWp.command, mavCommands) : undefined;

  const rows = mission?.waypoints ?? [];
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 30,
    overscan: 10,
  });

  if (!mission) {
    return (
      <div className="h-full flex items-center justify-center font-tech text-[11px] text-[#7F9A8A]">
        No mission
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0 bg-[#0E1511]">
      {/* Compact header */}
      <div className="h-7 shrink-0 px-2.5 bg-[#131D17] border-b border-[#6FBC91]/18 flex items-center justify-between gap-2 font-tech text-[10px]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: mission.color }}
          />
          <span className="font-semibold text-[#C8D8CE] truncate">{mission.name}</span>
          <span className="text-[#7F9A8A]">
            {mission.waypoints.length} WPs · {formatDistance(stats.dist)} ·{" "}
            {formatDuration(stats.time)}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setTool("wp")}
            className="px-1.5 py-0.5 bg-[#18251E] hover:bg-[#1F2F26] border border-[#6FBC91]/25 text-[#9BB4A5] cursor-pointer"
          >
            + WP
          </button>
          <button
            onClick={syncActiveMissionToLz}
            title="Snap HOME/Takeoff/Land to LZ"
            className="px-1.5 py-0.5 bg-[#18251E] hover:bg-[#1F2F26] border border-[#6FBC91]/25 text-[#8FD1AB] flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-2.5 h-2.5" />
            Sync LZ
          </button>
          <button
            onClick={reverseActiveMission}
            title="Reverse route"
            className="px-1.5 py-0.5 bg-[#18251E] hover:bg-[#1F2F26] border border-[#6FBC91]/25 text-[#9BB4A5] flex items-center gap-1 cursor-pointer"
          >
            <Repeat className="w-2.5 h-2.5" />
            Rev
          </button>
          <button
            onClick={clearActiveMissionWaypoints}
            title="Clear intermediate WPs"
            className="px-1.5 py-0.5 bg-[#18251E] hover:bg-[#1F2F26] border border-[#A8544B]/30 text-[#A8544B] cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Dynamic Param Label Bar for selected row */}
      <div className="h-6 shrink-0 px-2.5 bg-[#101914] border-b border-[#6FBC91]/15 flex items-center gap-4 font-tech text-[10px] text-[#7F9A8A]">
        <span className="text-[#8FC5A6]">
          {selectedWp ? (selectedWp.seq === 0 ? "HOME" : selectedDef?.shortName ?? `CMD ${selectedWp.command}`) : "PARAMS"}
        </span>
        <span>P1: {selectedDef?.param1Label ?? "—"}</span>
        <span>P2: {selectedDef?.param2Label ?? "—"}</span>
        <span>P3: {selectedDef?.param3Label ?? "—"}</span>
        <span>P4: {selectedDef?.param4Label ?? "—"}</span>
      </div>

      {/* Column Headers */}
      <div className="grid grid-cols-[34px_138px_48px_48px_48px_48px_156px_54px_54px_72px_68px] items-center px-2 py-1 bg-[#101914] border-b border-[#6FBC91]/18 font-tech text-[10px] text-[#7F9A8A] uppercase shrink-0">
        <div>Seq</div>
        <div>Command</div>
        <div className="text-right pr-1">P1</div>
        <div className="text-right pr-1">P2</div>
        <div className="text-right pr-1">P3</div>
        <div className="text-right pr-1">P4</div>
        <div className="pl-1">MGRS</div>
        <div className="text-right pr-1">Alt</div>
        <div className="text-center">Frame</div>
        <div>LZ</div>
        <div className="text-right">Ops</div>
      </div>

      {/* Virtualized Rows */}
      <div ref={parentRef} className="flex-1 overflow-auto font-tech text-[11px]">
        <div
          style={{
            height: `${rowVirtualizer.getTotalSize()}px`,
            width: "100%",
            position: "relative",
          }}
        >
          {rowVirtualizer.getVirtualItems().map((vRow) => {
            const wp = rows[vRow.index];
            const isSelected = wp.id === selectedWaypointId;
            const isHome = wp.seq === 0;
            return (
              <div
                key={wp.id}
                onClick={() => selectWaypoint(wp.id)}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  height: `${vRow.size}px`,
                  transform: `translateY(${vRow.start}px)`,
                }}
                className={`grid grid-cols-[34px_138px_48px_48px_48px_48px_156px_54px_54px_72px_68px] items-center px-2 border-b border-[#6FBC91]/10 ${
                  isSelected ? "bg-[#18251E]" : "hover:bg-[#131D17]"
                }`}
              >
                <div className="text-[#7F9A8A]">{wp.seq}</div>

                <div className="pr-1">
                  {isHome ? (
                    <span className="text-[#8FD1AB] font-semibold">HOME</span>
                  ) : (
                    <select
                      value={wp.command}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateWaypoint(mission.id, wp.id, { command: Number(e.target.value) })
                      }
                      className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-1 py-0.5 text-[10.5px] text-[#C8D8CE] focus:outline-none cursor-pointer"
                    >
                      {Object.entries(groupedCmds).map(([cat, list]) =>
                        list.length > 0 ? (
                          <optgroup key={cat} label={cat.toUpperCase()}>
                            {list.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.shortName}
                              </option>
                            ))}
                          </optgroup>
                        ) : null
                      )}
                    </select>
                  )}
                </div>

                {(["param1", "param2", "param3", "param4"] as const).map((field) => (
                  <div key={field} className="pr-1">
                    <input
                      type="number"
                      step="any"
                      value={wp[field]}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateWaypoint(mission.id, wp.id, {
                          [field]: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-transparent hover:bg-[#090E0B] focus:bg-[#090E0B] border border-transparent focus:border-[#6FBC91]/40 px-1 text-right text-[#9BB4A5] focus:outline-none"
                    />
                  </div>
                ))}

                <div className="pl-1 truncate">
                  <MgrsCell wp={wp} missionId={mission.id} />
                </div>

                <div className="pr-1">
                  <input
                    type="number"
                    step="1"
                    value={Math.round(wp.alt)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateWaypoint(mission.id, wp.id, {
                        alt: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-transparent hover:bg-[#090E0B] focus:bg-[#090E0B] border border-transparent focus:border-[#6FBC91]/40 px-1 text-right text-[#8DC3CF] focus:outline-none"
                  />
                </div>

                <div className="px-0.5">
                  <select
                    value={wp.frame}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateWaypoint(mission.id, wp.id, {
                        frame: Number(e.target.value) as MavFrame,
                      })
                    }
                    className="w-full bg-[#131D17] border border-[#6FBC91]/20 text-[9.5px] text-[#9BB4A5] py-0.5 text-center focus:outline-none cursor-pointer"
                  >
                    <option value={3}>REL</option>
                    <option value={0}>MSL</option>
                    <option value={10}>TERR</option>
                  </select>
                </div>

                <div className="truncate text-[10px]">
                  {wp.lzLocked ? (
                    <span className="text-[#8FD1AB] flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5 shrink-0" />
                      {boundLz?.name ?? "LZ"}
                    </span>
                  ) : (
                    <span className="text-[#5E7668]">—</span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-0.5">
                  {!isHome && (
                    <>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          moveWaypointOrder(mission.id, wp.id, -1);
                        }}
                        title="Up"
                        className="p-0.5 text-[#7F9A8A] hover:text-[#C8D8CE] cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          moveWaypointOrder(mission.id, wp.id, 1);
                        }}
                        title="Down"
                        className="p-0.5 text-[#7F9A8A] hover:text-[#C8D8CE] cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      insertWaypointBelow(mission.id, wp.id);
                    }}
                    title="Insert below"
                    className="p-0.5 text-[#7F9A8A] hover:text-[#8FD1AB] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  {!isHome && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteWaypoint(mission.id, wp.id);
                      }}
                      title="Delete"
                      className="p-0.5 text-[#7F9A8A] hover:text-[#A8544B] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
