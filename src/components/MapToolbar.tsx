import {
  Crosshair,
  Flag,
  Grid,
  Hexagon,
  MapPinPlus,
  MousePointer,
  Ruler,
  Spline,
  GitCommitHorizontal,
} from "lucide-react";
import { useMissionStore, type MapTool } from "../store/useMissionStore";

const TOOLS: Array<{
  id: MapTool;
  label: string;
  keyHint: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "select", label: "Select", keyHint: "V", Icon: MousePointer },
  { id: "wp", label: "WP", keyHint: "W", Icon: MapPinPlus },
  { id: "spline", label: "Spline", keyHint: "S", Icon: Spline },
  { id: "insert", label: "Insert", keyHint: "I", Icon: GitCommitHorizontal },
  { id: "survey", label: "Survey", keyHint: "P", Icon: Grid },
  { id: "fence", label: "Fence", keyHint: "G", Icon: Hexagon },
  { id: "rally", label: "Rally", keyHint: "R", Icon: Flag },
  { id: "lz", label: "LZ", keyHint: "L", Icon: Crosshair },
  { id: "measure", label: "Measure", keyHint: "M", Icon: Ruler },
];

export function MapToolbar() {
  const tool = useMissionStore((s) => s.tool);
  const setTool = useMissionStore((s) => s.setTool);
  const surveyPolygon = useMissionStore((s) => s.surveyPolygon);
  const clearSurveyPolygon = useMissionStore((s) => s.clearSurveyPolygon);
  const setAutoWpOpen = useMissionStore((s) => s.setAutoWpOpen);
  const fenceDraft = useMissionStore((s) => s.fenceDraft);
  const finishFenceDraft = useMissionStore((s) => s.finishFenceDraft);
  const clearFenceDraft = useMissionStore((s) => s.clearFenceDraft);
  const measurePoints = useMissionStore((s) => s.measurePoints);
  const clearMeasurePoints = useMissionStore((s) => s.clearMeasurePoints);

  return (
    <div className="absolute left-3 top-3 z-10 flex flex-col gap-2">
      <div className="flex flex-col gap-1 bg-[#0E1511]/92 backdrop-blur-xs border border-[#6FBC91]/25 p-1.5 bevel">
        {TOOLS.map(({ id, label, keyHint, Icon }) => {
          const active = tool === id;
          return (
            <button
              key={id}
              onClick={() => {
                setTool(id);
                if (id === "survey") setAutoWpOpen(true);
              }}
              title={`${label} (${keyHint})`}
              className={`bevel-sm px-2 py-1.5 font-tech text-[10px] flex items-center justify-between gap-2.5 transition cursor-pointer ${
                active
                  ? "bg-[#3E7D5B]/45 text-[#C8E9D5] border border-[#6FBC91]/55"
                  : "text-[#9BB4A5] hover:bg-[#18251E] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </span>
              <span className="text-[9px] text-[#6B8576]">{keyHint}</span>
            </button>
          );
        })}
      </div>

      {/* Contextual active-draft action pills */}
      {tool === "survey" && surveyPolygon.length > 0 && (
        <div className="bg-[#0E1511]/92 border border-[#B86D88]/45 p-1.5 bevel-sm flex flex-col gap-1 font-tech text-[10px]">
          <span className="text-[#C8D8CE] px-1">Poly: {surveyPolygon.length} pts</span>
          <button
            onClick={clearSurveyPolygon}
            className="px-2 py-1 bg-[#18251E] hover:bg-[#233329] text-[#B86D88] cursor-pointer"
          >
            Clear Poly
          </button>
        </div>
      )}

      {tool === "fence" && fenceDraft.length > 0 && (
        <div className="bg-[#0E1511]/92 border border-[#A8544B]/45 p-1.5 bevel-sm flex flex-col gap-1 font-tech text-[10px]">
          <span className="text-[#C8D8CE] px-1">Fence: {fenceDraft.length} pts</span>
          <button
            onClick={() => finishFenceDraft()}
            className="px-2 py-1 bg-[#3E7D5B] text-[#E2F0E8] cursor-pointer"
          >
            Finish
          </button>
          <button
            onClick={clearFenceDraft}
            className="px-2 py-1 bg-[#18251E] text-[#A8544B] cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {tool === "measure" && measurePoints.length > 0 && (
        <div className="bg-[#0E1511]/92 border border-[#5FA8B8]/45 p-1.5 bevel-sm flex flex-col gap-1 font-tech text-[10px]">
          <button
            onClick={clearMeasurePoints}
            className="px-2 py-1 bg-[#18251E] text-[#8DC3CF] cursor-pointer"
          >
            Clear ({measurePoints.length})
          </button>
        </div>
      )}
    </div>
  );
}
