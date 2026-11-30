import { useState } from "react";
import { formatDistance } from "../lib/mgrsFast";
import { useMissionStore } from "../store/useMissionStore";
import type { MavFrame, SurveyEntryCorner } from "../types/mission";

interface CameraPreset {
  name: string;
  sensorW: number;
  sensorH: number;
  focal: number;
  imgW: number;
  imgH: number;
}

const CAMERAS: CameraPreset[] = [
  { name: "Sony A7R IV (35mm)", sensorW: 35.7, sensorH: 23.8, focal: 35, imgW: 9504, imgH: 6336 },
  { name: "Sony RX1R II (35mm)", sensorW: 35.9, sensorH: 24.0, focal: 35, imgW: 7952, imgH: 5304 },
  { name: "DJI P1 (24mm)", sensorW: 35.9, sensorH: 24.0, focal: 24, imgW: 8192, imgH: 5460 },
  { name: "Mavic 3E (24mm eq)", sensorW: 17.3, sensorH: 13.0, focal: 12.3, imgW: 5280, imgH: 3956 },
];

export function AutoWpDrawer() {
  const open = useMissionStore((s) => s.autoWpOpen);
  const setAutoWpOpen = useMissionStore((s) => s.setAutoWpOpen);
  const surveyPolygon = useMissionStore((s) => s.surveyPolygon);
  const surveyPreview = useMissionStore((s) => s.surveyPreview);
  const setTool = useMissionStore((s) => s.setTool);
  const clearSurveyPolygon = useMissionStore((s) => s.clearSurveyPolygon);
  const previewSurveyGrid = useMissionStore((s) => s.previewSurveyGrid);
  const applySurveyGrid = useMissionStore((s) => s.applySurveyGrid);
  const applyLandingApproach = useMissionStore((s) => s.applyLandingApproach);
  const bulkUpdateActiveMission = useMissionStore((s) => s.bulkUpdateActiveMission);

  const [tab, setTab] = useState<"survey" | "approach" | "bulk">("survey");

  // Survey state
  const [camIdx, setCamIdx] = useState(0);
  const [altM, setAltM] = useState(90);
  const [frame, setFrame] = useState<MavFrame>(3);
  const [angleDeg, setAngleDeg] = useState(0);
  const [frontlapPct, setFrontlapPct] = useState(75);
  const [sidelapPct, setSidelapPct] = useState(65);
  const [overshootM, setOvershootM] = useState(15);
  const [crosshatch, setCrosshatch] = useState(false);
  const [entryCorner, setEntryCorner] = useState<SurveyEntryCorner>("bottomLeft");
  const [triggers, setTriggers] = useState(true);

  // Approach state
  const [appHeading, setAppHeading] = useState(270);
  const [appDist, setAppDist] = useState(250);
  const [appAlt, setAppAlt] = useState(60);

  // Bulk state
  const [bulkAlt, setBulkAlt] = useState(100);
  const [bulkFrame, setBulkFrame] = useState<MavFrame>(10);
  const [bulkSpeed, setBulkSpeed] = useState(18);

  if (!open) return null;

  const cam = CAMERAS[camIdx];

  const runPreview = async () => {
    return previewSurveyGrid({
      polygon: surveyPolygon,
      altitudeM: altM,
      frame,
      laneAngleDeg: angleDeg,
      frontlapPct,
      sidelapPct,
      sensorWidthMm: cam.sensorW,
      sensorHeightMm: cam.sensorH,
      focalLengthMm: cam.focal,
      imageWidthPx: cam.imgW,
      imageHeightPx: cam.imgH,
      overshootM,
      crosshatch,
      entryCorner,
      insertCameraTriggers: triggers,
      speedMs: 12,
    });
  };

  return (
    <aside className="w-[290px] shrink-0 bg-[#0E1511] border-l border-[#6FBC91]/20 flex flex-col p-2.5 gap-2.5 overflow-y-auto font-tech text-[11px]">
      <div className="flex items-center justify-between pb-2 border-b border-[#6FBC91]/18">
        <span className="text-[11px] font-semibold tracking-[0.12em] text-[#9ACBB0] uppercase">
          Auto WP
        </span>
        <button
          onClick={() => setAutoWpOpen(false)}
          className="px-1.5 py-0.5 bg-[#131D17] border border-[#6FBC91]/20 text-[#9BB4A5] cursor-pointer"
        >
          ×
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1 text-[10px]">
        {(["survey", "approach", "bulk"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`bevel-sm py-1 uppercase cursor-pointer ${
              tab === t
                ? "bg-[#3E7D5B] text-[#E2F0E8] font-semibold"
                : "bg-[#131D17] border border-[#6FBC91]/20 text-[#9BB4A5]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "survey" && (
        <div className="space-y-2">
          <div className="flex gap-1.5">
            <button
              onClick={() => setTool("survey")}
              className="flex-1 bevel-sm py-1.5 bg-[#131D17] hover:bg-[#18251E] border border-[#B86D88]/40 text-[#C8D8CE] cursor-pointer"
            >
              Draw Poly ({surveyPolygon.length})
            </button>
            <button
              onClick={clearSurveyPolygon}
              className="bevel-sm px-2.5 py-1.5 bg-[#131D17] border border-[#6FBC91]/20 text-[#7F9A8A] cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div>
            <div className="text-[10px] text-[#7F9A8A] mb-1">Camera</div>
            <select
              value={camIdx}
              onChange={(e) => setCamIdx(Number(e.target.value))}
              className="w-full bg-[#131D17] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE] focus:outline-none"
            >
              {CAMERAS.map((c, i) => (
                <option key={c.name} value={i}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[10px] text-[#7F9A8A] mb-1">Alt (m)</div>
              <input
                type="number"
                value={altM}
                onChange={(e) => setAltM(Number(e.target.value) || 10)}
                className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              />
            </div>
            <div>
              <div className="text-[10px] text-[#7F9A8A] mb-1">Frame</div>
              <select
                value={frame}
                onChange={(e) => setFrame(Number(e.target.value) as MavFrame)}
                className="w-full bg-[#131D17] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              >
                <option value={3}>REL</option>
                <option value={10}>TERR</option>
                <option value={0}>MSL</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[10px] text-[#7F9A8A] mb-1">Frontlap %</div>
              <input
                type="number"
                value={frontlapPct}
                onChange={(e) => setFrontlapPct(Number(e.target.value) || 50)}
                className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              />
            </div>
            <div>
              <div className="text-[10px] text-[#7F9A8A] mb-1">Sidelap %</div>
              <input
                type="number"
                value={sidelapPct}
                onChange={(e) => setSidelapPct(Number(e.target.value) || 50)}
                className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[10px] text-[#7F9A8A] mb-1">Angle °</div>
              <input
                type="number"
                value={angleDeg}
                onChange={(e) => setAngleDeg(Number(e.target.value) || 0)}
                className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              />
            </div>
            <div>
              <div className="text-[10px] text-[#7F9A8A] mb-1">Overshoot m</div>
              <input
                type="number"
                value={overshootM}
                onChange={(e) => setOvershootM(Number(e.target.value) || 0)}
                className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              />
            </div>
          </div>

          <div>
            <div className="text-[10px] text-[#7F9A8A] mb-1">Entry</div>
            <select
              value={entryCorner}
              onChange={(e) => setEntryCorner(e.target.value as SurveyEntryCorner)}
              className="w-full bg-[#131D17] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
            >
              <option value="bottomLeft">Bottom-Left</option>
              <option value="bottomRight">Bottom-Right</option>
              <option value="topLeft">Top-Left</option>
              <option value="topRight">Top-Right</option>
            </select>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-1.5 text-[10px] text-[#9BB4A5] cursor-pointer">
              <input
                type="checkbox"
                checked={crosshatch}
                onChange={(e) => setCrosshatch(e.target.checked)}
                className="accent-[#6FBC91]"
              />
              Crosshatch
            </label>
            <label className="flex items-center gap-1.5 text-[10px] text-[#9BB4A5] cursor-pointer">
              <input
                type="checkbox"
                checked={triggers}
                onChange={(e) => setTriggers(e.target.checked)}
                className="accent-[#6FBC91]"
              />
              Cam Trigg
            </label>
          </div>

          <button
            disabled={surveyPolygon.length < 3}
            onClick={() => void runPreview()}
            className="w-full bevel-sm py-1.5 bg-[#18251E] hover:bg-[#1F2F26] disabled:opacity-40 border border-[#6FBC91]/35 text-[#8FD1AB] cursor-pointer"
          >
            Preview Grid
          </button>

          {surveyPreview && (
            <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20 space-y-1 text-[10px] text-[#9BB4A5]">
              <div>Area: {(surveyPreview.areaM2 / 10_000).toFixed(2)} ha</div>
              <div>Dist: {formatDistance(surveyPreview.totalDistanceM)}</div>
              <div>
                GSD: {surveyPreview.gsdCmPerPx.toFixed(2)} cm/px · Photos:{" "}
                {surveyPreview.estimatedPhotos}
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  onClick={() => applySurveyGrid(surveyPreview, false)}
                  className="bevel-sm py-1 bg-[#3E7D5B] text-[#E2F0E8] font-semibold cursor-pointer"
                >
                  Apply
                </button>
                <button
                  onClick={() => applySurveyGrid(surveyPreview, true)}
                  className="bevel-sm py-1 bg-[#18251E] border border-[#6FBC91]/30 text-[#C8D8CE] cursor-pointer"
                >
                  New Mission
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "approach" && (
        <div className="space-y-2">
          <div>
            <div className="text-[10px] text-[#7F9A8A] mb-1">Inbound Heading °</div>
            <input
              type="number"
              value={appHeading}
              onChange={(e) => setAppHeading(Number(e.target.value) || 0)}
              className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
            />
          </div>
          <div>
            <div className="text-[10px] text-[#7F9A8A] mb-1">Distance (m)</div>
            <input
              type="number"
              value={appDist}
              onChange={(e) => setAppDist(Number(e.target.value) || 100)}
              className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
            />
          </div>
          <div>
            <div className="text-[10px] text-[#7F9A8A] mb-1">Entry Alt (m REL)</div>
            <input
              type="number"
              value={appAlt}
              onChange={(e) => setAppAlt(Number(e.target.value) || 30)}
              className="w-full bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
            />
          </div>
          <button
            onClick={() => void applyLandingApproach(appHeading, appDist, appAlt)}
            className="w-full bevel-sm py-1.5 bg-[#3E7D5B] hover:bg-[#498F6A] text-[#E2F0E8] font-semibold cursor-pointer"
          >
            Insert LZ Approach
          </button>
        </div>
      )}

      {tab === "bulk" && (
        <div className="space-y-2">
          <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20 space-y-1.5">
            <div className="text-[10px] text-[#7F9A8A]">Set All Alt (m)</div>
            <div className="flex gap-1.5">
              <input
                type="number"
                value={bulkAlt}
                onChange={(e) => setBulkAlt(Number(e.target.value) || 0)}
                className="flex-1 bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              />
              <button
                onClick={() => bulkUpdateActiveMission({ alt: bulkAlt })}
                className="px-2.5 bg-[#3E7D5B] text-[#E2F0E8] cursor-pointer"
              >
                Set
              </button>
            </div>
          </div>

          <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20 space-y-1.5">
            <div className="text-[10px] text-[#7F9A8A]">Set All Frame</div>
            <div className="flex gap-1.5">
              <select
                value={bulkFrame}
                onChange={(e) => setBulkFrame(Number(e.target.value) as MavFrame)}
                className="flex-1 bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              >
                <option value={3}>REL</option>
                <option value={0}>MSL</option>
                <option value={10}>TERR</option>
              </select>
              <button
                onClick={() => bulkUpdateActiveMission({ frame: bulkFrame })}
                className="px-2.5 bg-[#3E7D5B] text-[#E2F0E8] cursor-pointer"
              >
                Set
              </button>
            </div>
          </div>

          <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20 space-y-1.5">
            <div className="text-[10px] text-[#7F9A8A]">Speed (m/s)</div>
            <div className="flex gap-1.5">
              <input
                type="number"
                value={bulkSpeed}
                onChange={(e) => setBulkSpeed(Number(e.target.value) || 1)}
                className="flex-1 bg-[#090E0B] border border-[#6FBC91]/20 px-2 py-1 text-[#C8D8CE]"
              />
              <button
                onClick={() => bulkUpdateActiveMission({ speedMs: bulkSpeed })}
                className="px-2.5 bg-[#3E7D5B] text-[#E2F0E8] cursor-pointer"
              >
                Insert
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              onClick={() => bulkUpdateActiveMission({ convertSpline: "toSpline" })}
              className="bevel-sm py-1.5 bg-[#131D17] border border-[#6FBC91]/25 text-[#9BB4A5] cursor-pointer"
            >
              WP → Spline
            </button>
            <button
              onClick={() => bulkUpdateActiveMission({ convertSpline: "toWaypoint" })}
              className="bevel-sm py-1.5 bg-[#131D17] border border-[#6FBC91]/25 text-[#9BB4A5] cursor-pointer"
            >
              Spline → WP
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
