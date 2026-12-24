import { describe, expect, it } from "vitest";
import {
  decodeTilesetFlag,
  encodeTilesetFlag,
  generateParamCurve,
} from "../../src/engines/databaseEngine.js";

describe("database helper utilities", () => {
  it("generates valid 100-element class param curves", () => {
    const linear = generateParamCurve({ lv1: 100, lv99: 1000, curveType: "linear" });
    expect(linear).toHaveLength(100);
    expect(linear[0]).toBe(1);
    expect(linear[1]).toBe(100);
    expect(linear[99]).toBe(1000);
    expect(linear[50]).toBe(550);

    const early = generateParamCurve({
      lv1: 100,
      lv99: 1000,
      curveType: "mz_curve",
      curveFactor: -1,
    });
    const late = generateParamCurve({
      lv1: 100,
      lv99: 1000,
      curveType: "mz_curve",
      curveFactor: 1,
    });
    expect(early[50]).toBeGreaterThan(linear[50]);
    expect(late[50]).toBeLessThan(linear[50]);

    const overridden = generateParamCurve({
      lv1: 10,
      lv99: 99,
      curveType: "linear",
      overrides: { 10: 777 },
    });
    expect(overridden[10]).toBe(777);
  });

  it("encodes and decodes Tilesets.json flag bitmasks accurately", () => {
    const encoded = encodeTilesetFlag(0, {
      passDown: false,
      passUp: false,
      star: true,
      ladder: true,
      bush: true,
      counter: true,
      damageFloor: true,
      boatPassable: false,
      terrainTag: 5,
    });
    const decoded = decodeTilesetFlag(42, encoded);
    expect(decoded.passDown).toBe(false);
    expect(decoded.passUp).toBe(false);
    expect(decoded.passLeft).toBe(true);
    expect(decoded.passRight).toBe(true);
    expect(decoded.star).toBe(true);
    expect(decoded.ladder).toBe(true);
    expect(decoded.bush).toBe(true);
    expect(decoded.counter).toBe(true);
    expect(decoded.damageFloor).toBe(true);
    expect(decoded.boatPassable).toBe(false);
    expect(decoded.shipPassable).toBe(true);
    expect(decoded.terrainTag).toBe(5);
  });
});
