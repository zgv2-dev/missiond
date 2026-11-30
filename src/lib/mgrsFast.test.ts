import { describe, expect, test } from "bun:test";
import {
  destinationPoint,
  haversineDistanceM,
  initialBearingDeg,
  latlonToMgrsFast,
  mgrsToLatlonFast,
  parseMgrsTargetsFast,
} from "./mgrsFast";

describe("mgrsFast", () => {
  test("roundtrips northern & southern hemisphere coordinates within 1.5m", () => {
    const cases: Array<[number, number, string]> = [
      [38.889484, -77.035279, "18S UJ 23479 06481"],
      [51.45, -1.78, "30U WC"],
      [-33.8688, 151.2093, "56H LH"],
      [60.3913, 5.3221, "32V KN"], // Norway exception
    ];

    for (const [lat, lon, prefix] of cases) {
      const mgrs = latlonToMgrsFast(lat, lon, 5);
      expect(mgrs.startsWith(prefix)).toBe(true);
      const decoded = mgrsToLatlonFast(mgrs);
      const err = haversineDistanceM(lat, lon, decoded.lat, decoded.lon);
      expect(err).toBeLessThan(1.5);
    }
  });

  test("parses bulk target lines with altitude & label", () => {
    const lines = parseMgrsTargetsFast(
      "38S MB 44840 86420 120m TGT-01\nBAD_LINE\n38SMB4612087350\n"
    );
    expect(lines.length).toBe(3);
    expect(lines[0].valid).toBe(true);
    expect(lines[0].alt).toBe(120);
    expect(lines[0].label).toBe("TGT-01");
    expect(lines[1].valid).toBe(false);
    expect(lines[2].valid).toBe(true);
  });

  test("geodesic destination & bearing roundtrip", () => {
    const [lat2, lon2] = destinationPoint(51.45, -1.78, 90, 1000);
    const d = haversineDistanceM(51.45, -1.78, lat2, lon2);
    const b = initialBearingDeg(51.45, -1.78, lat2, lon2);
    expect(Math.abs(d - 1000)).toBeLessThan(1.0);
    expect(Math.abs(b - 90)).toBeLessThan(0.5);
  });
});
