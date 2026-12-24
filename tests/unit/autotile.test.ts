import { describe, expect, it } from "vitest";
import {
  computeFloorAutotileShape,
  computeWallAutotileShape,
  computeWaterfallAutotileShape,
  getAutotileCategory,
  getAutotileKind,
  getAutotileShape,
  getMapTile,
  makeAutotileId,
  recomputeAutotilesInRegion,
  setMapTile,
} from "../../src/engines/autotile.js";
import { createDefaultMapData } from "../../src/schemas/map.js";

describe("autotile engine", () => {
  it("categorizes A1, A2, A3, A4 and normal tiles accurately", () => {
    expect(getAutotileCategory(0)).toBe("none");
    expect(getAutotileCategory(1536)).toBe("none"); // A5
    expect(getAutotileCategory(2048)).toBe("floor"); // A1 water kind 0
    expect(getAutotileCategory(2048 + 5 * 48)).toBe("waterfall"); // A1 odd kind >= 4
    expect(getAutotileCategory(2816)).toBe("floor"); // A2 ground
    expect(getAutotileCategory(4352)).toBe("wall"); // A3 wall
    expect(getAutotileCategory(5888)).toBe("floor"); // A4 roof (ty=10 even)
    expect(getAutotileCategory(5888 + 8 * 48)).toBe("wall"); // A4 wall front (ty=11 odd)
  });

  it("computes floor autotile shapes matching MZ FLOOR_AUTOTILE_TABLE", () => {
    // Fully surrounded, no inner corners
    expect(
      computeFloorAutotileShape({
        left: false,
        top: false,
        right: false,
        bottom: false,
        topLeft: false,
        topRight: false,
        bottomRight: false,
        bottomLeft: false,
      })
    ).toBe(0);

    // Isolated 1x1 tile
    expect(
      computeFloorAutotileShape({
        left: true,
        top: true,
        right: true,
        bottom: true,
        topLeft: true,
        topRight: true,
        bottomRight: true,
        bottomLeft: true,
      })
    ).toBe(46);

    // Top-left corner of a filled rectangle (left & top borders, no inner BR corner)
    expect(
      computeFloorAutotileShape({
        left: true,
        top: true,
        right: false,
        bottom: false,
        topLeft: true,
        topRight: true,
        bottomRight: false,
        bottomLeft: true,
      })
    ).toBe(34);

    // Single inner corner (bottom-right missing only)
    expect(
      computeFloorAutotileShape({
        left: false,
        top: false,
        right: false,
        bottom: false,
        topLeft: false,
        topRight: false,
        bottomRight: true,
        bottomLeft: false,
      })
    ).toBe(4);
  });

  it("computes wall (16-shape) and waterfall (4-shape) autotiles", () => {
    expect(computeWallAutotileShape({ left: false, top: false, right: false, bottom: false })).toBe(0);
    expect(computeWallAutotileShape({ left: true, top: true, right: true, bottom: true })).toBe(15);
    expect(computeWallAutotileShape({ left: true, top: false, right: true, bottom: false })).toBe(5);
    expect(computeWaterfallAutotileShape({ left: false, right: false })).toBe(0);
    expect(computeWaterfallAutotileShape({ left: true, right: false })).toBe(1);
    expect(computeWaterfallAutotileShape({ left: false, right: true })).toBe(2);
    expect(computeWaterfallAutotileShape({ left: true, right: true })).toBe(3);
  });

  it("recomputes autotiles for a 3x3 grass patch on a map", () => {
    const map = createDefaultMapData({ width: 7, height: 7, tilesetId: 1 });
    const grassBase = 2816; // A2 kind 16
    for (let y = 2; y <= 4; y++) {
      for (let x = 2; x <= 4; x++) {
        setMapTile(map, x, y, 0, grassBase);
      }
    }
    const changed = recomputeAutotilesInRegion(map, 0, 2, 2, 4, 4);
    expect(changed).toBeGreaterThan(0);

    // Center (3,3) is fully surrounded -> shape 0
    expect(getAutotileShape(getMapTile(map, 3, 3, 0))).toBe(0);
    // Top-left (2,2) -> L+T border -> shape 34
    expect(getAutotileShape(getMapTile(map, 2, 2, 0))).toBe(34);
    // Bottom-right (4,4) -> R+B border -> shape 38
    expect(getAutotileShape(getMapTile(map, 4, 4, 0))).toBe(38);
    // Kind preserved
    expect(getAutotileKind(getMapTile(map, 2, 2, 0))).toBe(getAutotileKind(grassBase));
    expect(makeAutotileId(getAutotileKind(grassBase), 34)).toBe(getMapTile(map, 2, 2, 0));
  });
});
