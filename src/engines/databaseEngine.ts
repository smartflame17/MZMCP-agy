import path from "node:path";
import {
  COLLAPSE_TYPE_NAMES,
  DATABASE_FILES,
  DatabaseType,
  EFFECT_CODE_TO_NAME,
  EFFECT_NAME_TO_CODE,
  EffectName,
  PARAM_NAMES,
  PARTY_ABILITY_NAMES,
  SPARAM_NAMES,
  SPECIAL_FLAG_NAMES,
  TILESET_FLAG_BITS,
  TRAIT_CODE_TO_NAME,
  TRAIT_NAME_TO_CODE,
  TraitName,
  XPARAM_NAMES,
} from "../core/constants.js";
import {
  bumpSystemVersionId,
  getProjectFormatLevel,
  readJson,
  writeJsonAtomic,
} from "../core/jsonStore.js";
import { deepMerge } from "../core/toolUtils.js";
import {
  createDefaultRecord,
  DATABASE_SCHEMAS,
  Effect,
  Trait,
} from "../schemas/database.js";

export type DbRecord = Record<string, any>;
export type DbArray = Array<DbRecord | null>;

function dbFilePath(projectRoot: string, dbType: DatabaseType): string {
  return path.join(projectRoot, "data", DATABASE_FILES[dbType]);
}

export async function readDatabase(projectRoot: string, dbType: DatabaseType): Promise<DbArray> {
  return readJson<DbArray>(dbFilePath(projectRoot, dbType));
}

export async function writeDatabase(
  projectRoot: string,
  dbType: DatabaseType,
  arr: DbArray
): Promise<void> {
  if (arr.length === 0 || arr[0] !== null) {
    arr = [null, ...arr.filter((_, i) => i > 0 || arr[0] !== null)];
  }
  const formatLevel = await getProjectFormatLevel(projectRoot);
  await writeJsonAtomic(dbFilePath(projectRoot, dbType), arr, formatLevel);
  await bumpSystemVersionId(projectRoot);
}

function summarizeRecord(dbType: DatabaseType, rec: DbRecord): Record<string, unknown> {
  const base: Record<string, unknown> = { id: rec.id, name: rec.name ?? "" };
  switch (dbType) {
    case "actors":
      return {
        ...base,
        nickname: rec.nickname,
        classId: rec.classId,
        initialLevel: rec.initialLevel,
        maxLevel: rec.maxLevel,
        characterName: rec.characterName,
        faceName: rec.faceName,
      };
    case "classes":
      return {
        ...base,
        expParams: rec.expParams,
        learningsCount: Array.isArray(rec.learnings) ? rec.learnings.length : 0,
        traitsCount: Array.isArray(rec.traits) ? rec.traits.length : 0,
      };
    case "skills":
      return {
        ...base,
        stypeId: rec.stypeId,
        mpCost: rec.mpCost,
        tpCost: rec.tpCost,
        scope: rec.scope,
        occasion: rec.occasion,
        damageType: rec.damage?.type,
        formula: rec.damage?.formula,
      };
    case "items":
      return {
        ...base,
        itypeId: rec.itypeId,
        price: rec.price,
        consumable: rec.consumable,
        scope: rec.scope,
        occasion: rec.occasion,
      };
    case "weapons":
      return {
        ...base,
        wtypeId: rec.wtypeId,
        price: rec.price,
        atk: rec.params?.[2] ?? 0,
        mat: rec.params?.[4] ?? 0,
      };
    case "armors":
      return {
        ...base,
        atypeId: rec.atypeId,
        etypeId: rec.etypeId,
        price: rec.price,
        def: rec.params?.[3] ?? 0,
        mdf: rec.params?.[5] ?? 0,
      };
    case "enemies":
      return {
        ...base,
        battlerName: rec.battlerName,
        hp: rec.params?.[0] ?? 0,
        atk: rec.params?.[2] ?? 0,
        exp: rec.exp,
        gold: rec.gold,
      };
    case "troops":
      return {
        ...base,
        membersCount: Array.isArray(rec.members) ? rec.members.length : 0,
        pagesCount: Array.isArray(rec.pages) ? rec.pages.length : 0,
      };
    case "states":
      return {
        ...base,
        restriction: rec.restriction,
        priority: rec.priority,
        autoRemovalTiming: rec.autoRemovalTiming,
      };
    case "animations":
      return {
        ...base,
        effectName: rec.effectName,
        displayType: rec.displayType,
        scale: rec.scale,
        speed: rec.speed,
      };
    case "tilesets":
      return {
        ...base,
        mode: rec.mode,
        tilesetNames: rec.tilesetNames,
      };
    case "common_events":
      return {
        ...base,
        trigger: rec.trigger,
        switchId: rec.switchId,
        commandsCount: Array.isArray(rec.list) ? rec.list.length : 0,
      };
  }
}

export function annotateTrait(trait: Trait): Record<string, unknown> {
  const name = TRAIT_CODE_TO_NAME[trait.code] ?? `unknown_${trait.code}`;
  let dataLabel: string | undefined;
  if (trait.code === 21 || trait.code === 12) dataLabel = PARAM_NAMES[trait.dataId];
  else if (trait.code === 22) dataLabel = XPARAM_NAMES[trait.dataId];
  else if (trait.code === 23) dataLabel = SPARAM_NAMES[trait.dataId];
  else if (trait.code === 62) dataLabel = SPECIAL_FLAG_NAMES[trait.dataId];
  else if (trait.code === 63) dataLabel = COLLAPSE_TYPE_NAMES[trait.dataId];
  else if (trait.code === 64) dataLabel = PARTY_ABILITY_NAMES[trait.dataId];
  return { ...trait, codeName: name, ...(dataLabel ? { dataLabel } : {}) };
}

export function annotateEffect(effect: Effect): Record<string, unknown> {
  const name = EFFECT_CODE_TO_NAME[effect.code] ?? `unknown_${effect.code}`;
  let dataLabel: string | undefined;
  if ([31, 32, 33, 34, 42].includes(effect.code)) dataLabel = PARAM_NAMES[effect.dataId];
  return { ...effect, codeName: name, ...(dataLabel ? { dataLabel } : {}) };
}

export async function listDatabaseRecords(
  projectRoot: string,
  dbType: DatabaseType,
  options: { search?: string; includeEmpty?: boolean; offset?: number; limit?: number } = {}
) {
  const arr = await readDatabase(projectRoot, dbType);
  const { search, includeEmpty = false, offset = 0, limit = 50 } = options;
  const q = search?.toLowerCase();

  const filtered: Record<string, unknown>[] = [];
  for (let i = 1; i < arr.length; i++) {
    const rec = arr[i];
    if (!rec) continue;
    const name = String(rec.name ?? "");
    if (!includeEmpty && name.trim() === "") continue;
    if (q) {
      const hay = `${name} ${rec.note ?? ""} ${rec.description ?? ""}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    filtered.push(summarizeRecord(dbType, rec));
  }

  return {
    database: dbType,
    totalSlots: Math.max(0, arr.length - 1),
    totalMatched: filtered.length,
    offset,
    limit,
    items: filtered.slice(offset, offset + limit),
  };
}

export async function getDatabaseRecords(
  projectRoot: string,
  dbType: DatabaseType,
  ids: number[],
  options: { annotate?: boolean; omitLargeArrays?: boolean } = {}
) {
  const arr = await readDatabase(projectRoot, dbType);
  const { annotate = false, omitLargeArrays = false } = options;
  const results: Record<string, unknown>[] = [];

  for (const id of ids) {
    if (id < 1 || id >= arr.length || !arr[id]) {
      throw new Error(`${dbType} record with id ${id} not found (max id: ${arr.length - 1})`);
    }
    const rec = structuredClone(arr[id]!);
    if (omitLargeArrays) {
      if (dbType === "tilesets" && Array.isArray(rec.flags)) {
        rec.flags = `[${rec.flags.length} entries omitted; use tileset_edit_flags to inspect]`;
      }
      if (dbType === "classes" && Array.isArray(rec.params)) {
        rec.paramsSummary = rec.params.map((curve: number[], idx: number) => ({
          param: PARAM_NAMES[idx] ?? `p${idx}`,
          lv1: curve[1],
          lv50: curve[50],
          lv99: curve[99],
        }));
        delete rec.params;
      }
    }
    if (annotate) {
      if (Array.isArray(rec.traits)) {
        rec.traitsAnnotated = rec.traits.map((t: Trait) => annotateTrait(t));
      }
      if (Array.isArray(rec.effects)) {
        rec.effectsAnnotated = rec.effects.map((e: Effect) => annotateEffect(e));
      }
    }
    results.push(rec);
  }
  return results;
}

export async function createDatabaseRecord(
  projectRoot: string,
  dbType: DatabaseType,
  data: Record<string, unknown>,
  options: { id?: number; reuseEmptySlot?: boolean } = {}
): Promise<DbRecord> {
  const arr = await readDatabase(projectRoot, dbType);
  let targetId = options.id;

  if (targetId !== undefined) {
    if (targetId < 1) throw new Error("id must be >= 1");
    while (arr.length <= targetId) {
      arr.push(createDefaultRecord(dbType, arr.length));
    }
  } else if (options.reuseEmptySlot) {
    for (let i = 1; i < arr.length; i++) {
      const rec = arr[i];
      if (!rec || (typeof rec.name === "string" && rec.name.trim() === "")) {
        targetId = i;
        break;
      }
    }
    if (targetId === undefined) {
      targetId = arr.length;
    }
  } else {
    targetId = arr.length;
  }

  const base = createDefaultRecord(dbType, targetId);
  const merged = deepMerge(base, { ...data, id: targetId });
  const validated = DATABASE_SCHEMAS[dbType].parse(merged);

  arr[targetId] = validated;
  await writeDatabase(projectRoot, dbType, arr);
  return validated;
}

export async function updateDatabaseRecord(
  projectRoot: string,
  dbType: DatabaseType,
  id: number,
  patch: Record<string, unknown>
): Promise<DbRecord> {
  const arr = await readDatabase(projectRoot, dbType);
  if (id < 1 || id >= arr.length || !arr[id]) {
    throw new Error(`${dbType} record with id ${id} not found (max id: ${arr.length - 1})`);
  }
  const merged = deepMerge(arr[id]!, { ...patch, id });
  const validated = DATABASE_SCHEMAS[dbType].parse(merged);
  arr[id] = validated;
  await writeDatabase(projectRoot, dbType, arr);
  return validated;
}

export async function deleteDatabaseRecord(
  projectRoot: string,
  dbType: DatabaseType,
  id: number,
  options: { trimTrailing?: boolean } = {}
): Promise<{ deletedId: number; newMaxId: number }> {
  const arr = await readDatabase(projectRoot, dbType);
  if (id < 1 || id >= arr.length) {
    throw new Error(`${dbType} record with id ${id} out of range (max id: ${arr.length - 1})`);
  }
  arr[id] = createDefaultRecord(dbType, id);
  if (options.trimTrailing) {
    while (arr.length > 2) {
      const last = arr[arr.length - 1];
      if (!last || String(last.name ?? "").trim() === "") {
        arr.pop();
      } else {
        break;
      }
    }
  }
  await writeDatabase(projectRoot, dbType, arr);
  return { deletedId: id, newMaxId: arr.length - 1 };
}

export async function resizeDatabase(
  projectRoot: string,
  dbType: DatabaseType,
  newMax: number
): Promise<{ database: DatabaseType; previousMax: number; newMax: number }> {
  if (newMax < 1 || newMax > 9999) {
    throw new Error("newMax must be between 1 and 9999");
  }
  const arr = await readDatabase(projectRoot, dbType);
  const previousMax = Math.max(0, arr.length - 1);
  if (newMax + 1 > arr.length) {
    for (let id = arr.length; id <= newMax; id++) {
      arr.push(createDefaultRecord(dbType, id));
    }
  } else if (newMax + 1 < arr.length) {
    arr.length = newMax + 1;
  }
  await writeDatabase(projectRoot, dbType, arr);
  return { database: dbType, previousMax, newMax };
}

/**
 * Generates a 100-element MZ class parameter curve ([0]=1, [1..99]=levels 1..99).
 * curveType:
 * - "linear": straight line from lv1 to lv99
 * - "mz_curve": MZ-style growth curve controlled by curveFactor (-1 = fast early, 0 = linear, +1 = late bloomer)
 * - "quadratic": quadratic interpolation
 * - "exponential": geometric growth from lv1 to lv99
 */
export function generateParamCurve(options: {
  lv1: number;
  lv99: number;
  curveType?: "linear" | "mz_curve" | "quadratic" | "exponential";
  curveFactor?: number;
  overrides?: Record<number, number>;
}): number[] {
  const { lv1, lv99, curveType = "mz_curve", curveFactor = 0, overrides } = options;
  const clampedFactor = Math.max(-1, Math.min(1, curveFactor));
  const arr = new Array<number>(100).fill(0);
  arr[0] = 1;

  for (let lv = 1; lv <= 99; lv++) {
    const t = (lv - 1) / 98;
    let value: number;
    if (curveType === "linear") {
      value = lv1 + (lv99 - lv1) * t;
    } else if (curveType === "quadratic") {
      value = lv1 + (lv99 - lv1) * t * t;
    } else if (curveType === "exponential" && lv1 > 0 && lv99 > 0) {
      value = lv1 * Math.pow(lv99 / lv1, t);
    } else {
      // MZ-style blend between fast (sqrt), linear, and slow (t^2)
      const exp = Math.pow(2, clampedFactor);
      value = lv1 + (lv99 - lv1) * Math.pow(t, exp);
    }
    arr[lv] = Math.max(0, Math.round(value));
  }

  if (overrides) {
    for (const [lvStr, val] of Object.entries(overrides)) {
      const lv = Number(lvStr);
      if (Number.isInteger(lv) && lv >= 1 && lv <= 99) {
        arr[lv] = Math.max(0, Math.round(val));
      }
    }
  }
  return arr;
}

export async function setClassParamCurves(
  projectRoot: string,
  classId: number,
  curves: Array<{
    param: number | (typeof PARAM_NAMES)[number];
    lv1: number;
    lv99: number;
    curveType?: "linear" | "mz_curve" | "quadratic" | "exponential";
    curveFactor?: number;
    overrides?: Record<number, number>;
  }>
) {
  const arr = await readDatabase(projectRoot, "classes");
  const cls = arr[classId];
  if (!cls) throw new Error(`Class ${classId} not found`);

  const summary: Record<string, { lv1: number; lv25: number; lv50: number; lv99: number }> = {};
  for (const spec of curves) {
    const paramIndex =
      typeof spec.param === "number"
        ? spec.param
        : PARAM_NAMES.indexOf(spec.param as (typeof PARAM_NAMES)[number]);
    if (paramIndex < 0 || paramIndex > 7) {
      throw new Error(`Invalid param specifier: ${String(spec.param)}`);
    }
    const generated = generateParamCurve(spec);
    cls.params[paramIndex] = generated;
    summary[PARAM_NAMES[paramIndex]] = {
      lv1: generated[1],
      lv25: generated[25],
      lv50: generated[50],
      lv99: generated[99],
    };
  }

  await writeDatabase(projectRoot, "classes", arr);
  return { classId, name: cls.name, updatedParams: summary };
}

export function resolveTraitCode(codeOrName: number | string): number {
  if (typeof codeOrName === "number") return codeOrName;
  const code = TRAIT_NAME_TO_CODE[codeOrName as TraitName];
  if (code === undefined) {
    throw new Error(
      `Unknown trait name "${codeOrName}". Valid names: ${Object.keys(TRAIT_NAME_TO_CODE).join(", ")}`
    );
  }
  return code;
}

export function resolveEffectCode(codeOrName: number | string): number {
  if (typeof codeOrName === "number") return codeOrName;
  const code = EFFECT_NAME_TO_CODE[codeOrName as EffectName];
  if (code === undefined) {
    throw new Error(
      `Unknown effect name "${codeOrName}". Valid names: ${Object.keys(EFFECT_NAME_TO_CODE).join(", ")}`
    );
  }
  return code;
}

export async function editTraitsOrEffects(
  projectRoot: string,
  dbType: DatabaseType,
  id: number,
  targetField: "traits" | "effects",
  mode: "add" | "replace" | "remove",
  entries: Array<Record<string, unknown>>
) {
  const validTraitDbs: DatabaseType[] = [
    "actors",
    "classes",
    "weapons",
    "armors",
    "enemies",
    "states",
  ];
  const validEffectDbs: DatabaseType[] = ["skills", "items"];

  if (targetField === "traits" && !validTraitDbs.includes(dbType)) {
    throw new Error(`Database "${dbType}" does not support traits`);
  }
  if (targetField === "effects" && !validEffectDbs.includes(dbType)) {
    throw new Error(`Database "${dbType}" does not support effects`);
  }

  const arr = await readDatabase(projectRoot, dbType);
  const rec = arr[id];
  if (!rec) throw new Error(`${dbType} record ${id} not found`);

  if (targetField === "traits") {
    const normalized: Trait[] = entries.map((e) => ({
      code: resolveTraitCode(e.code as number | string),
      dataId: Number(e.dataId ?? 0),
      value: Number(e.value ?? 0),
    }));
    const current: Trait[] = Array.isArray(rec.traits) ? rec.traits : [];
    if (mode === "replace") {
      rec.traits = normalized;
    } else if (mode === "add") {
      rec.traits = [...current, ...normalized];
    } else {
      rec.traits = current.filter(
        (t) =>
          !normalized.some(
            (r) =>
              t.code === r.code &&
              (entries.some((e) => e.dataId === undefined) || t.dataId === r.dataId)
          )
      );
    }
    await writeDatabase(projectRoot, dbType, arr);
    return {
      database: dbType,
      id,
      traits: rec.traits.map((t: Trait) => annotateTrait(t)),
    };
  } else {
    const normalized: Effect[] = entries.map((e) => ({
      code: resolveEffectCode(e.code as number | string),
      dataId: Number(e.dataId ?? 0),
      value1: Number(e.value1 ?? 0),
      value2: Number(e.value2 ?? 0),
    }));
    const current: Effect[] = Array.isArray(rec.effects) ? rec.effects : [];
    if (mode === "replace") {
      rec.effects = normalized;
    } else if (mode === "add") {
      rec.effects = [...current, ...normalized];
    } else {
      rec.effects = current.filter(
        (ef) => !normalized.some((r) => ef.code === r.code && ef.dataId === r.dataId)
      );
    }
    await writeDatabase(projectRoot, dbType, arr);
    return {
      database: dbType,
      id,
      effects: rec.effects.map((e: Effect) => annotateEffect(e)),
    };
  }
}

export interface DecodedTileFlag {
  tileId: number;
  rawFlag: number;
  passDown: boolean;
  passLeft: boolean;
  passRight: boolean;
  passUp: boolean;
  star: boolean;
  ladder: boolean;
  bush: boolean;
  counter: boolean;
  damageFloor: boolean;
  boatPassable: boolean;
  shipPassable: boolean;
  airshipLandable: boolean;
  terrainTag: number;
}

export function decodeTilesetFlag(tileId: number, rawFlag: number): DecodedTileFlag {
  return {
    tileId,
    rawFlag,
    passDown: (rawFlag & TILESET_FLAG_BITS.PASS_DOWN) === 0,
    passLeft: (rawFlag & TILESET_FLAG_BITS.PASS_LEFT) === 0,
    passRight: (rawFlag & TILESET_FLAG_BITS.PASS_RIGHT) === 0,
    passUp: (rawFlag & TILESET_FLAG_BITS.PASS_UP) === 0,
    star: (rawFlag & TILESET_FLAG_BITS.STAR) !== 0,
    ladder: (rawFlag & TILESET_FLAG_BITS.LADDER) !== 0,
    bush: (rawFlag & TILESET_FLAG_BITS.BUSH) !== 0,
    counter: (rawFlag & TILESET_FLAG_BITS.COUNTER) !== 0,
    damageFloor: (rawFlag & TILESET_FLAG_BITS.DAMAGE_FLOOR) !== 0,
    boatPassable: (rawFlag & TILESET_FLAG_BITS.BOAT_BLOCKED) === 0,
    shipPassable: (rawFlag & TILESET_FLAG_BITS.SHIP_BLOCKED) === 0,
    airshipLandable: (rawFlag & TILESET_FLAG_BITS.AIRSHIP_BLOCKED) === 0,
    terrainTag: (rawFlag >> 12) & 0x07,
  };
}

export function encodeTilesetFlag(
  currentRaw: number,
  patch: Partial<Omit<DecodedTileFlag, "tileId" | "rawFlag">> & { passable?: boolean }
): number {
  let flag = currentRaw;
  const setBit = (bit: number, on: boolean) => {
    flag = on ? flag | bit : flag & ~bit;
  };

  if (patch.passable !== undefined) {
    setBit(TILESET_FLAG_BITS.PASS_ALL, !patch.passable);
  }
  if (patch.passDown !== undefined) setBit(TILESET_FLAG_BITS.PASS_DOWN, !patch.passDown);
  if (patch.passLeft !== undefined) setBit(TILESET_FLAG_BITS.PASS_LEFT, !patch.passLeft);
  if (patch.passRight !== undefined) setBit(TILESET_FLAG_BITS.PASS_RIGHT, !patch.passRight);
  if (patch.passUp !== undefined) setBit(TILESET_FLAG_BITS.PASS_UP, !patch.passUp);
  if (patch.star !== undefined) setBit(TILESET_FLAG_BITS.STAR, patch.star);
  if (patch.ladder !== undefined) setBit(TILESET_FLAG_BITS.LADDER, patch.ladder);
  if (patch.bush !== undefined) setBit(TILESET_FLAG_BITS.BUSH, patch.bush);
  if (patch.counter !== undefined) setBit(TILESET_FLAG_BITS.COUNTER, patch.counter);
  if (patch.damageFloor !== undefined) setBit(TILESET_FLAG_BITS.DAMAGE_FLOOR, patch.damageFloor);
  if (patch.boatPassable !== undefined) setBit(TILESET_FLAG_BITS.BOAT_BLOCKED, !patch.boatPassable);
  if (patch.shipPassable !== undefined) setBit(TILESET_FLAG_BITS.SHIP_BLOCKED, !patch.shipPassable);
  if (patch.airshipLandable !== undefined)
    setBit(TILESET_FLAG_BITS.AIRSHIP_BLOCKED, !patch.airshipLandable);
  if (patch.terrainTag !== undefined) {
    const tag = Math.max(0, Math.min(7, Math.floor(patch.terrainTag)));
    flag = (flag & ~TILESET_FLAG_BITS.TERRAIN_TAG_MASK) | (tag << 12);
  }
  return flag;
}

export async function editTilesetFlags(
  projectRoot: string,
  tilesetId: number,
  action: "get" | "set",
  updates: Array<
    { tileId: number } & Partial<Omit<DecodedTileFlag, "tileId" | "rawFlag">> & {
      passable?: boolean;
    }
  >
): Promise<{ tilesetId: number; name: string; flags: DecodedTileFlag[] }> {
  const arr = await readDatabase(projectRoot, "tilesets");
  const ts = arr[tilesetId];
  if (!ts) throw new Error(`Tileset ${tilesetId} not found`);
  if (!Array.isArray(ts.flags)) ts.flags = new Array<number>(8192).fill(0);

  const results: DecodedTileFlag[] = [];
  for (const item of updates) {
    if (item.tileId < 0 || item.tileId >= 8192) {
      throw new Error(`tileId ${item.tileId} out of range (0..8191)`);
    }
    const current = ts.flags[item.tileId] ?? 0;
    if (action === "set") {
      const next = encodeTilesetFlag(current, item);
      ts.flags[item.tileId] = next;
      results.push(decodeTilesetFlag(item.tileId, next));
    } else {
      results.push(decodeTilesetFlag(item.tileId, current));
    }
  }

  if (action === "set") {
    await writeDatabase(projectRoot, "tilesets", arr);
  }
  return { tilesetId, name: ts.name, flags: results };
}
