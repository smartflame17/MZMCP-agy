import fs from "node:fs/promises";
import path from "node:path";
import { TILE_CONSTANTS, TILESET_FLAG_BITS } from "../core/constants.js";
import {
  bumpSystemVersionId,
  getProjectFormatLevel,
  readJson,
  writeJsonAtomic,
} from "../core/jsonStore.js";
import { deepMerge, formatMapFilename } from "../core/toolUtils.js";
import { createDefaultMapData, MapData, MapDataSchema, MapInfo } from "../schemas/map.js";
import {
  getAutotileCategory,
  getAutotileKind,
  getMapTile,
  isAutotile,
  recomputeAutotilesInRegion,
  setMapTile,
} from "./autotile.js";
import { readDatabase } from "./databaseEngine.js";

function mapInfosPath(projectRoot: string): string {
  return path.join(projectRoot, "data", "MapInfos.json");
}

function mapFilePath(projectRoot: string, mapId: number): string {
  return path.join(projectRoot, "data", formatMapFilename(mapId));
}

export async function readMapInfos(projectRoot: string): Promise<Array<MapInfo | null>> {
  return readJson<Array<MapInfo | null>>(mapInfosPath(projectRoot));
}

export async function writeMapInfos(
  projectRoot: string,
  mapInfos: Array<MapInfo | null>
): Promise<void> {
  const formatLevel = await getProjectFormatLevel(projectRoot);
  await writeJsonAtomic(mapInfosPath(projectRoot), mapInfos, formatLevel);
  await bumpSystemVersionId(projectRoot);
}

export async function readMap(projectRoot: string, mapId: number): Promise<MapData> {
  return readJson<MapData>(mapFilePath(projectRoot, mapId));
}

export async function writeMap(projectRoot: string, mapId: number, map: MapData): Promise<void> {
  const formatLevel = await getProjectFormatLevel(projectRoot);
  await writeJsonAtomic(mapFilePath(projectRoot, mapId), map, formatLevel);
  await bumpSystemVersionId(projectRoot);
}

export async function listMaps(projectRoot: string) {
  const mapInfos = await readMapInfos(projectRoot);
  const tilesets = await readDatabase(projectRoot, "tilesets").catch(() => []);

  const nodes: Array<Record<string, unknown>> = [];
  for (const info of mapInfos) {
    if (!info) continue;
    let width = 0;
    let height = 0;
    let tilesetId = 0;
    let displayName = "";
    let eventCount = 0;
    try {
      const m = await readMap(projectRoot, info.id);
      width = m.width;
      height = m.height;
      tilesetId = m.tilesetId;
      displayName = m.displayName;
      eventCount = (m.events ?? []).filter((e) => e !== null).length;
    } catch {
      // missing file reported by validator
    }
    nodes.push({
      id: info.id,
      name: info.name,
      displayName,
      parentId: info.parentId,
      order: info.order,
      width,
      height,
      tilesetId,
      tilesetName: tilesets[tilesetId]?.name ?? "",
      eventCount,
    });
  }
  nodes.sort((a, b) => Number(a.order) - Number(b.order));
  return { count: nodes.length, maps: nodes };
}

export async function getMapInfoAndProps(projectRoot: string, mapId: number) {
  const mapInfos = await readMapInfos(projectRoot);
  const info = mapInfos[mapId];
  if (!info) throw new Error(`Map ${mapId} not found in MapInfos.json`);
  const map = await readMap(projectRoot, mapId);
  const { data: _data, events, ...props } = map;
  return {
    mapInfo: info,
    properties: props,
    eventCount: (events ?? []).filter((e) => e !== null).length,
  };
}

export async function createMap(
  projectRoot: string,
  options: {
    name: string;
    width?: number;
    height?: number;
    tilesetId?: number;
    parentId?: number;
    displayName?: string;
    defaultTileId?: number;
    properties?: Record<string, unknown>;
  }
) {
  const mapInfos = await readMapInfos(projectRoot);
  if (mapInfos.length === 0) mapInfos.push(null);

  const parentId = options.parentId ?? 0;
  if (parentId !== 0 && !mapInfos[parentId]) {
    throw new Error(`parentId ${parentId} does not exist in MapInfos.json`);
  }

  let newId = -1;
  for (let i = 1; i < mapInfos.length; i++) {
    if (mapInfos[i] === null) {
      newId = i;
      break;
    }
  }
  if (newId === -1) newId = mapInfos.length;

  const maxOrder = mapInfos.reduce((acc, m) => (m && m.order > acc ? m.order : acc), 0);
  const width = options.width ?? 17;
  const height = options.height ?? 13;
  const tilesetId = options.tilesetId ?? 1;

  let mapData = createDefaultMapData({
    width,
    height,
    tilesetId,
    displayName: options.displayName ?? "",
    defaultTileId: options.defaultTileId ?? 0,
  });
  if (options.properties) {
    const { data: _d, events: _e, width: _w, height: _h, ...safeProps } = options.properties;
    mapData = deepMerge(mapData, safeProps);
  }
  mapData = MapDataSchema.parse(mapData);

  const mapInfo: MapInfo = {
    id: newId,
    expanded: false,
    name: options.name,
    order: maxOrder + 1,
    parentId,
    scrollX: 0,
    scrollY: 0,
  };
  mapInfos[newId] = mapInfo;

  await writeMap(projectRoot, newId, mapData);
  await writeMapInfos(projectRoot, mapInfos);

  return {
    id: newId,
    fileName: formatMapFilename(newId),
    mapInfo,
    width: mapData.width,
    height: mapData.height,
    tilesetId: mapData.tilesetId,
  };
}

export async function updateMap(
  projectRoot: string,
  mapId: number,
  options: {
    name?: string;
    parentId?: number;
    order?: number;
    properties?: Record<string, unknown>;
    resize?: {
      width: number;
      height: number;
      offsetX?: number;
      offsetY?: number;
      fillTileId?: number;
    };
  }
) {
  const mapInfos = await readMapInfos(projectRoot);
  const info = mapInfos[mapId];
  if (!info) throw new Error(`Map ${mapId} not found in MapInfos.json`);

  let map = await readMap(projectRoot, mapId);
  let infoChanged = false;

  if (options.name !== undefined) {
    info.name = options.name;
    infoChanged = true;
  }
  if (options.parentId !== undefined) {
    if (options.parentId === mapId) throw new Error("A map cannot be its own parent");
    if (options.parentId !== 0 && !mapInfos[options.parentId]) {
      throw new Error(`parentId ${options.parentId} does not exist`);
    }
    info.parentId = options.parentId;
    infoChanged = true;
  }
  if (options.order !== undefined) {
    info.order = options.order;
    infoChanged = true;
  }

  if (options.properties) {
    const { data: _d, events: _e, width: _w, height: _h, ...safeProps } = options.properties;
    map = deepMerge(map, safeProps);
  }

  const outOfBoundsEvents: Array<{ id: number; name: string; oldX: number; oldY: number }> = [];
  if (options.resize) {
    const { width: newW, height: newH, offsetX = 0, offsetY = 0, fillTileId = 0 } = options.resize;
    if (newW < 1 || newH < 1 || newW > 256 || newH > 256) {
      throw new Error("Map width and height must be between 1 and 256");
    }
    const newData = new Array<number>(newW * newH * 6).fill(0);
    if (fillTileId > 0) {
      for (let i = 0; i < newW * newH; i++) newData[i] = fillTileId;
    }

    for (let z = 0; z < 6; z++) {
      for (let y = 0; y < map.height; y++) {
        const ny = y + offsetY;
        if (ny < 0 || ny >= newH) continue;
        for (let x = 0; x < map.width; x++) {
          const nx = x + offsetX;
          if (nx < 0 || nx >= newW) continue;
          newData[(z * newH + ny) * newW + nx] = getMapTile(map, x, y, z);
        }
      }
    }

    map.width = newW;
    map.height = newH;
    map.data = newData;

    // Shift events
    for (const ev of map.events) {
      if (!ev) continue;
      const oldX = ev.x;
      const oldY = ev.y;
      const nx = ev.x + offsetX;
      const ny = ev.y + offsetY;
      if (nx < 0 || nx >= newW || ny < 0 || ny >= newH) {
        outOfBoundsEvents.push({ id: ev.id, name: ev.name, oldX, oldY });
        ev.x = Math.max(0, Math.min(newW - 1, nx));
        ev.y = Math.max(0, Math.min(newH - 1, ny));
      } else {
        ev.x = nx;
        ev.y = ny;
      }
    }
  }

  map = MapDataSchema.parse(map);
  await writeMap(projectRoot, mapId, map);
  if (infoChanged) await writeMapInfos(projectRoot, mapInfos);

  return {
    mapId,
    name: info.name,
    width: map.width,
    height: map.height,
    clampedOutOfBoundsEvents: outOfBoundsEvents,
  };
}

export async function deleteMap(
  projectRoot: string,
  mapId: number,
  childStrategy: "reparent" | "cascade" = "reparent"
) {
  const mapInfos = await readMapInfos(projectRoot);
  const target = mapInfos[mapId];
  if (!target) throw new Error(`Map ${mapId} not found in MapInfos.json`);

  const toDelete = new Set<number>([mapId]);
  if (childStrategy === "cascade") {
    let added = true;
    while (added) {
      added = false;
      for (const info of mapInfos) {
        if (info && !toDelete.has(info.id) && toDelete.has(info.parentId)) {
          toDelete.add(info.id);
          added = true;
        }
      }
    }
  } else {
    for (const info of mapInfos) {
      if (info && info.parentId === mapId) {
        info.parentId = target.parentId;
      }
    }
  }

  const deletedIds: number[] = [];
  for (const id of toDelete) {
    mapInfos[id] = null;
    deletedIds.push(id);
    await fs.unlink(mapFilePath(projectRoot, id)).catch(() => undefined);
  }
  while (mapInfos.length > 1 && mapInfos[mapInfos.length - 1] === null) {
    mapInfos.pop();
  }

  await writeMapInfos(projectRoot, mapInfos);
  return { deletedIds, childStrategy };
}

export type TilePaintOp =
  | { op: "set_tile"; x: number; y: number; layer: number; tileId: number }
  | { op: "fill_rect"; x: number; y: number; width: number; height: number; layer: number; tileId: number }
  | { op: "draw_border"; x: number; y: number; width: number; height: number; layer: number; tileId: number }
  | { op: "draw_line"; x0: number; y0: number; x1: number; y1: number; layer: number; tileId: number }
  | { op: "flood_fill"; x: number; y: number; layer: number; tileId: number }
  | { op: "clear_rect"; x: number; y: number; width: number; height: number; layer?: number }
  | {
      op: "copy_rect";
      srcX: number;
      srcY: number;
      width: number;
      height: number;
      dstX: number;
      dstY: number;
      layers?: number[];
    };

export async function paintMapTiles(
  projectRoot: string,
  mapId: number,
  operations: TilePaintOp[],
  autoTile = true
) {
  const map = await readMap(projectRoot, mapId);
  const dirtyBoundsByLayer = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();

  const markDirty = (layer: number, x: number, y: number) => {
    if (layer < 0 || layer > 3) return;
    const b = dirtyBoundsByLayer.get(layer);
    if (!b) dirtyBoundsByLayer.set(layer, { x0: x, y0: y, x1: x, y1: y });
    else {
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
    }
  };

  let cellsWritten = 0;
  const put = (x: number, y: number, layer: number, tileId: number) => {
    if (x < 0 || x >= map.width || y < 0 || y >= map.height || layer < 0 || layer > 3) return;
    setMapTile(map, x, y, layer, tileId);
    markDirty(layer, x, y);
    cellsWritten++;
  };

  for (const op of operations) {
    switch (op.op) {
      case "set_tile":
        put(op.x, op.y, op.layer, op.tileId);
        break;
      case "fill_rect":
        for (let y = op.y; y < op.y + op.height; y++) {
          for (let x = op.x; x < op.x + op.width; x++) {
            put(x, y, op.layer, op.tileId);
          }
        }
        break;
      case "draw_border":
        for (let x = op.x; x < op.x + op.width; x++) {
          put(x, op.y, op.layer, op.tileId);
          put(x, op.y + op.height - 1, op.layer, op.tileId);
        }
        for (let y = op.y; y < op.y + op.height; y++) {
          put(op.x, y, op.layer, op.tileId);
          put(op.x + op.width - 1, y, op.layer, op.tileId);
        }
        break;
      case "draw_line": {
        let x0 = op.x0;
        let y0 = op.y0;
        const x1 = op.x1;
        const y1 = op.y1;
        const dx = Math.abs(x1 - x0);
        const dy = Math.abs(y1 - y0);
        const sx = x0 < x1 ? 1 : -1;
        const sy = y0 < y1 ? 1 : -1;
        let err = dx - dy;
        while (true) {
          put(x0, y0, op.layer, op.tileId);
          if (x0 === x1 && y0 === y1) break;
          const e2 = 2 * err;
          if (e2 > -dy) {
            err -= dy;
            x0 += sx;
          }
          if (e2 < dx) {
            err += dx;
            y0 += sy;
          }
        }
        break;
      }
      case "flood_fill": {
        if (op.x < 0 || op.x >= map.width || op.y < 0 || op.y >= map.height) break;
        const targetTile = getMapTile(map, op.x, op.y, op.layer);
        const targetIsAuto = isAutotile(targetTile);
        const targetKind = targetIsAuto ? getAutotileKind(targetTile) : -1;
        const newIsAuto = isAutotile(op.tileId);
        const newKind = newIsAuto ? getAutotileKind(op.tileId) : -1;
        if (targetTile === op.tileId || (targetIsAuto && newIsAuto && targetKind === newKind)) break;

        const visited = new Uint8Array(map.width * map.height);
        const queue: Array<[number, number]> = [[op.x, op.y]];
        visited[op.y * map.width + op.x] = 1;
        while (queue.length > 0) {
          const [cx, cy] = queue.shift()!;
          put(cx, cy, op.layer, op.tileId);
          for (const [nx, ny] of [
            [cx - 1, cy],
            [cx + 1, cy],
            [cx, cy - 1],
            [cx, cy + 1],
          ]) {
            if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) continue;
            const idx = ny * map.width + nx;
            if (visited[idx]) continue;
            const t = getMapTile(map, nx, ny, op.layer);
            const matches = targetIsAuto
              ? isAutotile(t) && getAutotileKind(t) === targetKind
              : t === targetTile;
            if (matches) {
              visited[idx] = 1;
              queue.push([nx, ny]);
            }
          }
        }
        break;
      }
      case "clear_rect": {
        const layers = op.layer !== undefined ? [op.layer] : [0, 1, 2, 3];
        for (const z of layers) {
          for (let y = op.y; y < op.y + op.height; y++) {
            for (let x = op.x; x < op.x + op.width; x++) {
              put(x, y, z, 0);
            }
          }
        }
        break;
      }
      case "copy_rect": {
        const layers = op.layers ?? [0, 1, 2, 3];
        // Buffer first so overlapping src/dst works cleanly
        const buf: Array<{ z: number; dx: number; dy: number; tileId: number }> = [];
        for (const z of layers) {
          for (let dy = 0; dy < op.height; dy++) {
            for (let dx = 0; dx < op.width; dx++) {
              buf.push({
                z,
                dx,
                dy,
                tileId: getMapTile(map, op.srcX + dx, op.srcY + dy, z),
              });
            }
          }
        }
        for (const c of buf) {
          put(op.dstX + c.dx, op.dstY + c.dy, c.z, c.tileId);
        }
        break;
      }
    }
  }

  let autotilesAdjusted = 0;
  if (autoTile) {
    for (const [layer, b] of dirtyBoundsByLayer.entries()) {
      autotilesAdjusted += recomputeAutotilesInRegion(map, layer, b.x0, b.y0, b.x1, b.y1);
    }
  }

  await writeMap(projectRoot, mapId, map);
  return {
    mapId,
    operationsCount: operations.length,
    cellsWritten,
    autotilesAdjusted,
  };
}

export async function editRegionsShadowsEncounters(
  projectRoot: string,
  mapId: number,
  options: {
    regionRects?: Array<{ x: number; y: number; width: number; height: number; regionId: number }>;
    regionCells?: Array<{ x: number; y: number; regionId: number }>;
    shadowRects?: Array<{ x: number; y: number; width: number; height: number; shadowBits: number }>;
    shadowCells?: Array<{ x: number; y: number; shadowBits: number }>;
    autoShadow?: boolean;
    encounterList?: Array<{ troopId: number; weight: number; regionSet: number[] }>;
    encounterStep?: number;
  }
) {
  const map = await readMap(projectRoot, mapId);

  for (const r of options.regionRects ?? []) {
    const val = Math.max(0, Math.min(255, Math.floor(r.regionId)));
    for (let y = r.y; y < r.y + r.height; y++) {
      for (let x = r.x; x < r.x + r.width; x++) {
        setMapTile(map, x, y, 5, val);
      }
    }
  }
  for (const c of options.regionCells ?? []) {
    setMapTile(map, c.x, c.y, 5, Math.max(0, Math.min(255, Math.floor(c.regionId))));
  }
  for (const s of options.shadowRects ?? []) {
    const val = Math.max(0, Math.min(15, Math.floor(s.shadowBits)));
    for (let y = s.y; y < s.y + s.height; y++) {
      for (let x = s.x; x < s.x + s.width; x++) {
        setMapTile(map, x, y, 4, val);
      }
    }
  }
  for (const c of options.shadowCells ?? []) {
    setMapTile(map, c.x, c.y, 4, Math.max(0, Math.min(15, Math.floor(c.shadowBits))));
  }

  if (options.autoShadow) {
    // MZ automatic wall drop shadow: if left neighbor is a wall (A3 or A4 wall) and current cell is not a wall, cast left-half shadow (bit0 | bit2 = 5)
    const isWallTile = (x: number, y: number): boolean => {
      const t0 = getMapTile(map, x, y, 0);
      return getAutotileCategory(t0) === "wall";
    };
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const leftIsWall = x > 0 && isWallTile(x - 1, y);
        const curIsWall = isWallTile(x, y);
        const topLeftIsWall = x > 0 && y > 0 && isWallTile(x - 1, y - 1);
        setMapTile(map, x, y, 4, leftIsWall && !curIsWall && topLeftIsWall ? 5 : 0);
      }
    }
  }

  if (options.encounterList !== undefined) {
    map.encounterList = options.encounterList;
  }
  if (options.encounterStep !== undefined) {
    map.encounterStep = options.encounterStep;
  }

  await writeMap(projectRoot, mapId, map);
  return {
    mapId,
    encounterStep: map.encounterStep,
    encounterCount: map.encounterList.length,
    autoShadowApplied: Boolean(options.autoShadow),
  };
}

export async function inspectMapTiles(
  projectRoot: string,
  mapId: number,
  options: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    mode?: "ascii" | "raw" | "passability" | "regions";
    layer?: number;
  } = {}
) {
  const map = await readMap(projectRoot, mapId);
  const x0 = Math.max(0, options.x ?? 0);
  const y0 = Math.max(0, options.y ?? 0);
  const w = Math.min(map.width - x0, options.width ?? Math.min(40, map.width - x0));
  const h = Math.min(map.height - y0, options.height ?? Math.min(40, map.height - y0));
  const mode = options.mode ?? "ascii";

  if (mode === "raw") {
    const layers = options.layer !== undefined ? [options.layer] : [0, 1, 2, 3, 4, 5];
    const grid: Record<string, number[][]> = {};
    for (const z of layers) {
      const rows: number[][] = [];
      for (let y = y0; y < y0 + h; y++) {
        const row: number[] = [];
        for (let x = x0; x < x0 + w; x++) {
          row.push(getMapTile(map, x, y, z));
        }
        rows.push(row);
      }
      grid[`layer_${z}`] = rows;
    }
    return { mapId, region: { x: x0, y: y0, width: w, height: h }, grid };
  }

  if (mode === "regions") {
    const rows: string[] = [];
    for (let y = y0; y < y0 + h; y++) {
      const cells: string[] = [];
      for (let x = x0; x < x0 + w; x++) {
        const r = getMapTile(map, x, y, 5);
        cells.push(r === 0 ? " ." : String(r).padStart(2, " "));
      }
      rows.push(`${String(y).padStart(2, " ")}| ${cells.join(" ")}`);
    }
    return { mapId, region: { x: x0, y: y0, width: w, height: h }, ascii: rows.join("\n") };
  }

  if (mode === "passability") {
    const tilesets = await readDatabase(projectRoot, "tilesets");
    const flags: number[] = tilesets[map.tilesetId]?.flags ?? [];
    const eventPos = new Map<string, number>();
    for (const ev of map.events ?? []) {
      if (ev) eventPos.set(`${ev.x},${ev.y}`, ev.id);
    }

    const isPassable = (x: number, y: number): boolean => {
      for (let z = 3; z >= 0; z--) {
        const tid = getMapTile(map, x, y, z);
        if (tid === 0) continue;
        const f = flags[tid] ?? 0;
        if ((f & TILESET_FLAG_BITS.STAR) !== 0) continue;
        return (f & TILESET_FLAG_BITS.PASS_ALL) !== TILESET_FLAG_BITS.PASS_ALL;
      }
      return false;
    };

    const rows: string[] = [];
    for (let y = y0; y < y0 + h; y++) {
      let line = `${String(y).padStart(2, " ")}| `;
      for (let x = x0; x < x0 + w; x++) {
        const evId = eventPos.get(`${x},${y}`);
        if (evId !== undefined) line += "E ";
        else line += isPassable(x, y) ? ". " : "# ";
      }
      rows.push(line.trimEnd());
    }
    return {
      mapId,
      tilesetId: map.tilesetId,
      region: { x: x0, y: y0, width: w, height: h },
      legend: { ".": "passable", "#": "blocked", E: "event" },
      ascii: rows.join("\n"),
    };
  }

  // ASCII tile preview
  const palette = ".,:#*+=~%@&abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const keyToSymbol = new Map<string, string>();
  const legend: Record<string, string> = {};
  let symIdx = 0;

  const eventMap = new Map<string, { id: number; name: string }>();
  for (const ev of map.events ?? []) {
    if (ev) eventMap.set(`${ev.x},${ev.y}`, { id: ev.id, name: ev.name });
  }

  const tileKey = (x: number, y: number): { key: string; desc: string } => {
    const z = options.layer;
    if (z !== undefined) {
      const tid = getMapTile(map, x, y, z);
      if (tid === 0) return { key: "0", desc: "empty" };
      if (isAutotile(tid)) {
        const kind = getAutotileKind(tid);
        const base = TILE_CONSTANTS.TILE_ID_A1 + kind * 48;
        return { key: `A:${kind}`, desc: `autotile kind=${kind} (base=${base}, ${getAutotileCategory(tid)})` };
      }
      return { key: `N:${tid}`, desc: `tileId=${tid}` };
    }
    // Composite top-most non-zero tile (preferring upper decorations, else ground)
    for (let lz = 3; lz >= 0; lz--) {
      const tid = getMapTile(map, x, y, lz);
      if (tid === 0) continue;
      if (isAutotile(tid)) {
        const kind = getAutotileKind(tid);
        const base = TILE_CONSTANTS.TILE_ID_A1 + kind * 48;
        return {
          key: `L${lz}:A${kind}`,
          desc: `L${lz} autotile kind=${kind} (base=${base}, ${getAutotileCategory(tid)})`,
        };
      }
      return { key: `L${lz}:N${tid}`, desc: `L${lz} tileId=${tid}` };
    }
    return { key: "0", desc: "empty" };
  };

  const rows: string[] = [];
  const eventsInRegion: Array<{ id: number; name: string; x: number; y: number }> = [];

  for (let y = y0; y < y0 + h; y++) {
    let line = `${String(y).padStart(2, " ")}| `;
    for (let x = x0; x < x0 + w; x++) {
      const ev = eventMap.get(`${x},${y}`);
      if (ev) {
        line += "!";
        eventsInRegion.push({ ...ev, x, y });
        continue;
      }
      const { key, desc } = tileKey(x, y);
      let sym = keyToSymbol.get(key);
      if (!sym) {
        sym = key === "0" ? " " : palette[symIdx++ % palette.length];
        keyToSymbol.set(key, sym);
        legend[sym] = desc;
      }
      line += sym;
    }
    rows.push(line);
  }
  if (eventsInRegion.length > 0) {
    legend["!"] = "Map Event (see eventsInRegion)";
  }

  return {
    mapId,
    mapSize: { width: map.width, height: map.height },
    region: { x: x0, y: y0, width: w, height: h },
    legend,
    eventsInRegion,
    ascii: rows.join("\n"),
  };
}
