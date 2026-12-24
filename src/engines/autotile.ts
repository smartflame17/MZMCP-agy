import { TILE_CONSTANTS } from "../core/constants.js";
import { MapData } from "../schemas/map.js";

export type AutotileCategory = "none" | "floor" | "wall" | "waterfall";

export function isAutotile(tileId: number): boolean {
  return tileId >= TILE_CONSTANTS.TILE_ID_A1 && tileId < TILE_CONSTANTS.TILE_ID_MAX;
}

export function getAutotileKind(tileId: number): number {
  return Math.floor((tileId - TILE_CONSTANTS.TILE_ID_A1) / 48);
}

export function getAutotileShape(tileId: number): number {
  return (tileId - TILE_CONSTANTS.TILE_ID_A1) % 48;
}

export function makeAutotileId(kind: number, shape: number): number {
  return TILE_CONSTANTS.TILE_ID_A1 + kind * 48 + shape;
}

export function getAutotileCategory(tileId: number): AutotileCategory {
  if (!isAutotile(tileId)) return "none";
  const kind = getAutotileKind(tileId);
  if (tileId < TILE_CONSTANTS.TILE_ID_A2) {
    // A1: kinds 0..3 are water/animated floor; kinds >= 4: even=water floor, odd=waterfall
    if (kind >= 4 && kind % 2 === 1) return "waterfall";
    return "floor";
  }
  if (tileId < TILE_CONSTANTS.TILE_ID_A3) {
    // A2: ground floor autotiles
    return "floor";
  }
  if (tileId < TILE_CONSTANTS.TILE_ID_A4) {
    // A3: building/wall autotiles (16 shapes)
    return "wall";
  }
  // A4: ty = floor(kind / 8); even rows are roof tops (floor), odd rows are wall fronts (wall)
  const ty = Math.floor(kind / 8);
  return ty % 2 === 1 ? "wall" : "floor";
}

/**
 * Computes exact RPG Maker MZ Floor Autotile shape index (0..46)
 * verified against Tilemap.FLOOR_AUTOTILE_TABLE in rmmz_core.js.
 *
 * Borders = true when the neighbor does NOT match this autotile kind.
 * Inner corners = true when the diagonal neighbor does NOT match (only matters when adjacent cardinals match).
 */
export function computeFloorAutotileShape(borders: {
  left: boolean;
  top: boolean;
  right: boolean;
  bottom: boolean;
  topLeft: boolean;
  topRight: boolean;
  bottomRight: boolean;
  bottomLeft: boolean;
}): number {
  const { left: L, top: T, right: R, bottom: B } = borders;
  const tl = !L && !T && borders.topLeft ? 1 : 0;
  const tr = !T && !R && borders.topRight ? 1 : 0;
  const br = !R && !B && borders.bottomRight ? 1 : 0;
  const bl = !B && !L && borders.bottomLeft ? 1 : 0;

  const mask = (L ? 1 : 0) | (T ? 2 : 0) | (R ? 4 : 0) | (B ? 8 : 0);

  switch (mask) {
    case 0: // No cardinal borders: 0..15
      return tl | (tr << 1) | (br << 2) | (bl << 3);
    case 1: // L only: 16..19
      return 16 + (tr | (br << 1));
    case 2: // T only: 20..23
      return 20 + (br | (bl << 1));
    case 4: // R only: 24..27
      return 24 + (bl | (tl << 1));
    case 8: // B only: 28..31
      return 28 + (tl | (tr << 1));
    case 5: // L + R
      return 32;
    case 10: // T + B
      return 33;
    case 3: // L + T: 34..35
      return 34 + br;
    case 6: // T + R: 36..37
      return 36 + bl;
    case 12: // R + B: 38..39
      return 38 + tl;
    case 9: // B + L: 40..41
      return 40 + tr;
    case 7: // L + T + R
      return 42;
    case 11: // L + T + B
      return 43;
    case 13: // L + R + B
      return 44;
    case 14: // T + R + B
      return 45;
    case 15: // L + T + R + B (isolated)
      return 46;
    default:
      return 0;
  }
}

/**
 * Computes exact RPG Maker MZ Wall Autotile shape index (0..15)
 * verified against Tilemap.WALL_AUTOTILE_TABLE in rmmz_core.js.
 */
export function computeWallAutotileShape(borders: {
  left: boolean;
  top: boolean;
  right: boolean;
  bottom: boolean;
}): number {
  return (
    (borders.left ? 1 : 0) |
    (borders.top ? 2 : 0) |
    (borders.right ? 4 : 0) |
    (borders.bottom ? 8 : 0)
  );
}

/**
 * Computes exact RPG Maker MZ Waterfall Autotile shape index (0..3)
 * verified against Tilemap.WATERFALL_AUTOTILE_TABLE in rmmz_core.js.
 */
export function computeWaterfallAutotileShape(borders: {
  left: boolean;
  right: boolean;
}): number {
  return (borders.left ? 1 : 0) | (borders.right ? 2 : 0);
}

export function getMapTile(map: MapData, x: number, y: number, z: number): number {
  if (x < 0 || x >= map.width || y < 0 || y >= map.height || z < 0 || z >= 6) return 0;
  return map.data[(z * map.height + y) * map.width + x] ?? 0;
}

export function setMapTile(map: MapData, x: number, y: number, z: number, value: number): void {
  if (x < 0 || x >= map.width || y < 0 || y >= map.height || z < 0 || z >= 6) return;
  map.data[(z * map.height + y) * map.width + x] = value;
}

/**
 * Recomputes autotile shapes in [x0..x1, y0..y1] (expanded by 1 tile for neighbor edges)
 * on the given tile layer (0..3). Out-of-bounds neighbors count as matching (same as MZ editor).
 */
export function recomputeAutotilesInRegion(
  map: MapData,
  layer: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number {
  if (layer < 0 || layer > 3) return 0;
  const minX = Math.max(0, Math.min(x0, x1) - 1);
  const maxX = Math.min(map.width - 1, Math.max(x0, x1) + 1);
  const minY = Math.max(0, Math.min(y0, y1) - 1);
  const maxY = Math.min(map.height - 1, Math.max(y0, y1) + 1);

  const sameKind = (nx: number, ny: number, kind: number): boolean => {
    if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) {
      // RPG Maker MZ treats map edges as continuing the same autotile
      return true;
    }
    const nTile = getMapTile(map, nx, ny, layer);
    return isAutotile(nTile) && getAutotileKind(nTile) === kind;
  };

  let updated = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tileId = getMapTile(map, x, y, layer);
      const cat = getAutotileCategory(tileId);
      if (cat === "none") continue;
      const kind = getAutotileKind(tileId);

      const left = !sameKind(x - 1, y, kind);
      const top = !sameKind(x, y - 1, kind);
      const right = !sameKind(x + 1, y, kind);
      const bottom = !sameKind(x, y + 1, kind);

      let shape = 0;
      if (cat === "floor") {
        shape = computeFloorAutotileShape({
          left,
          top,
          right,
          bottom,
          topLeft: !sameKind(x - 1, y - 1, kind),
          topRight: !sameKind(x + 1, y - 1, kind),
          bottomRight: !sameKind(x + 1, y + 1, kind),
          bottomLeft: !sameKind(x - 1, y + 1, kind),
        });
      } else if (cat === "wall") {
        shape = computeWallAutotileShape({ left, top, right, bottom });
      } else if (cat === "waterfall") {
        shape = computeWaterfallAutotileShape({ left, right });
      }

      const nextTileId = makeAutotileId(kind, shape);
      if (nextTileId !== tileId) {
        setMapTile(map, x, y, layer, nextTileId);
        updated++;
      }
    }
  }
  return updated;
}
