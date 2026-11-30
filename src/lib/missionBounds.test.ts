import { describe, expect, test } from "bun:test";
import { getMissionInsertionBounds } from "../store/useMissionStore";
import type { Waypoint } from "../types/mission";

function wp(seq: number, command: number): Waypoint {
  return {
    id: `w-${seq}`,
    seq,
    current: seq === 0 ? 1 : 0,
    frame: 3,
    command,
    param1: 0,
    param2: 0,
    param3: 0,
    param4: 0,
    lat: 51.45,
    lon: -1.78,
    mgrs: "30U WC 84774 00574",
    alt: 50,
    autocontinue: 1,
    lzLocked: false,
  };
}

describe("getMissionInsertionBounds", () => {
  test("places waypoints strictly between TAKEOFF and LAND", () => {
    const bounds = getMissionInsertionBounds([wp(0, 16), wp(1, 22), wp(2, 21)]);
    expect(bounds).toEqual({ minIdx: 2, maxIdx: 2 });
  });

  test("handles VTOL_TAKEOFF, intermediate WPs, DO_LAND_START, and VTOL_LAND", () => {
    const bounds = getMissionInsertionBounds([
      wp(0, 16),
      wp(1, 84),
      wp(2, 16),
      wp(3, 19),
      wp(4, 189),
      wp(5, 85),
    ]);
    expect(bounds).toEqual({ minIdx: 2, maxIdx: 4 });
  });

  test("handles RTL at the end", () => {
    const bounds = getMissionInsertionBounds([wp(0, 16), wp(1, 22), wp(2, 16), wp(3, 20)]);
    expect(bounds).toEqual({ minIdx: 2, maxIdx: 3 });
  });

  test("handles mission without takeoff or landing", () => {
    const bounds = getMissionInsertionBounds([wp(0, 16), wp(1, 16), wp(2, 16)]);
    expect(bounds).toEqual({ minIdx: 1, maxIdx: 3 });
  });
});
