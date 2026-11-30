import { useEffect, useRef } from "react";
import { AutoWpDrawer } from "./components/AutoWpDrawer";
import { BulkMgrsModal } from "./components/BulkMgrsModal";
import { CacheModal } from "./components/CacheModal";
import { ElevationGraph } from "./components/ElevationGraph";
import { MapViewport } from "./components/MapViewport";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { WaypointTable } from "./components/WaypointTable";
import { useMissionStore } from "./store/useMissionStore";

export function App() {
  const init = useMissionStore((s) => s.init);
  const bottomDockHeight = useMissionStore((s) => s.bottomDockHeight);
  const splitPct = useMissionStore((s) => s.splitPct);
  const setBottomDockHeight = useMissionStore((s) => s.setBottomDockHeight);
  const setSplitPct = useMissionStore((s) => s.setSplitPct);
  const toast = useMissionStore((s) => s.toast);

  const dockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void init();
  }, [init]);

  const startVerticalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = bottomDockHeight;
    const onMove = (ev: MouseEvent) => {
      setBottomDockHeight(startH + (startY - ev.clientY));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startHorizontalSplit = (e: React.MouseEvent) => {
    e.preventDefault();
    const el = dockRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      setSplitPct(pct);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#090E0B] text-[#C8D8CE] overflow-hidden select-none">
      <TopBar />

      <div className="flex-1 min-h-0 flex">
        <Sidebar />
        <MapViewport />
        <AutoWpDrawer />
      </div>

      {/* Vertical Dock Resize Handle */}
      <div
        onMouseDown={startVerticalResize}
        className="h-1.5 shrink-0 bg-[#0E1511] border-t border-[#6FBC91]/22 hover:bg-[#6FBC91]/25 cursor-row-resize transition"
      />

      {/* Bottom Dock: Waypoint Matrix + Elevation Profile */}
      <div
        ref={dockRef}
        style={{ height: `${bottomDockHeight}px` }}
        className="shrink-0 flex min-h-0 bg-[#0E1511]"
      >
        <div style={{ width: `${splitPct}%` }} className="h-full min-w-0">
          <WaypointTable />
        </div>
        <div
          onMouseDown={startHorizontalSplit}
          className="w-1.5 shrink-0 bg-[#0E1511] border-x border-[#6FBC91]/20 hover:bg-[#6FBC91]/25 cursor-col-resize transition"
        />
        <div style={{ width: `${100 - splitPct}%` }} className="h-full min-w-0">
          <ElevationGraph />
        </div>
      </div>

      <BulkMgrsModal />
      <CacheModal />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-[#131D17] border border-[#6FBC91]/45 bevel-sm px-3 py-1.5 font-tech text-[11px] text-[#8FD1AB] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
