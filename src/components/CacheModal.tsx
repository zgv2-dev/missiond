import { useEffect, useState } from "react";
import { backend } from "../lib/backend";
import { useMissionStore } from "../store/useMissionStore";
import type { CacheStats } from "../types/mission";

export function CacheModal() {
  const open = useMissionStore((s) => s.cacheModalOpen);
  const setOpen = useMissionStore((s) => s.setCacheModalOpen);
  const setToast = useMissionStore((s) => s.setToast);
  const refreshElevationProfile = useMissionStore((s) => s.refreshElevationProfile);

  const [stats, setStats] = useState<CacheStats | null>(null);

  const loadStats = async () => {
    const s = await backend.getCacheStats();
    setStats(s);
  };

  useEffect(() => {
    if (open) void loadStats();
  }, [open]);

  if (!open) return null;

  const sizeMb = stats ? (stats.dbSizeBytes / (1024 * 1024)).toFixed(2) : "0.00";

  return (
    <div className="fixed inset-0 z-50 bg-[#050806]/75 backdrop-blur-xs flex items-center justify-center p-6">
      <div className="w-full max-w-[440px] bg-[#0E1511] border border-[#6FBC91]/40 bevel p-4 font-tech text-[11px]">
        <div className="flex items-center justify-between pb-2.5 border-b border-[#6FBC91]/20">
          <h2 className="text-xs font-semibold tracking-[0.14em] text-[#9ACBB0] uppercase">
            Cache &amp; DEM
          </h2>
          <button
            onClick={() => setOpen(false)}
            className="px-2 py-0.5 bg-[#131D17] border border-[#6FBC91]/25 text-[#9BB4A5] cursor-pointer"
          >
            ×
          </button>
        </div>

        <div className="space-y-2 my-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
              <div className="text-[10px] text-[#7F9A8A]">Esri</div>
              <div className="text-[#C8D8CE] font-semibold mt-0.5">
                {stats?.esriTileCount ?? 0}
              </div>
            </div>
            <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
              <div className="text-[10px] text-[#7F9A8A]">DEM</div>
              <div className="text-[#C8D8CE] font-semibold mt-0.5">
                {stats?.demTileCount ?? 0}
              </div>
            </div>
            <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
              <div className="text-[10px] text-[#7F9A8A]">Size</div>
              <div className="text-[#8FD1AB] font-semibold mt-0.5">{sizeMb} MB</div>
            </div>
          </div>

          <div className="p-2 bg-[#131D17] border border-[#6FBC91]/20">
            <div className="text-[10px] text-[#7F9A8A]">SRTM .hgt Dir</div>
            <div className="text-[10px] text-[#C8D8CE] truncate mt-0.5">
              {stats?.localHgtDir ?? "None (Terrarium)"}
            </div>
            <div className="flex gap-2 mt-2">
              <button
                onClick={async () => {
                  const dir = await backend.pickLocalHgtDir();
                  if (dir) {
                    await loadStats();
                    void refreshElevationProfile();
                  }
                }}
                className="bevel-sm px-2.5 py-1 bg-[#18251E] border border-[#6FBC91]/30 text-[#8FD1AB] cursor-pointer"
              >
                Set Dir
              </button>
              {stats?.localHgtDir && (
                <button
                  onClick={async () => {
                    await backend.clearLocalHgtDir();
                    await loadStats();
                    void refreshElevationProfile();
                  }}
                  className="bevel-sm px-2.5 py-1 bg-[#18251E] border border-[#6FBC91]/20 text-[#9BB4A5] cursor-pointer"
                >
                  Clear Dir
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-[#6FBC91]/18">
          <button
            onClick={async () => {
              await backend.clearTileCache();
              await loadStats();
              setToast("Cache cleared");
            }}
            className="bevel-sm px-3 py-1 bg-[#2A1513] border border-[#A8544B]/45 text-[#A8544B] cursor-pointer"
          >
            Clear Cache
          </button>
          <button
            onClick={() => setOpen(false)}
            className="bevel-sm px-4 py-1 bg-[#3E7D5B] text-[#E2F0E8] font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
