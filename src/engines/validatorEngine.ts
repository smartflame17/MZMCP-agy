import fs from "node:fs/promises";
import path from "node:path";
import { ASSET_CATEGORIES, AssetCategory, DATABASE_FILES, DatabaseType } from "../core/constants.js";
import { readJson } from "../core/jsonStore.js";
import { formatMapFilename } from "../core/toolUtils.js";
import { EventCommand } from "../schemas/database.js";
import { MapData, MapInfo } from "../schemas/map.js";

export interface ValidationIssue {
  severity: "error" | "warning";
  category: string;
  location: string;
  message: string;
}

async function collectAssetSet(projectRoot: string, category: AssetCategory): Promise<Set<string>> {
  const spec = ASSET_CATEGORIES[category];
  const fullDir = path.join(projectRoot, spec.dir);
  const set = new Set<string>();
  try {
    const entries = await fs.readdir(fullDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if ((spec.exts as readonly string[]).includes(ext)) {
        set.add(entry.name.slice(0, -ext.length));
      }
    }
  } catch {
    // missing folder treated as empty set
  }
  return set;
}

function validateCommandList(
  list: EventCommand[] | undefined,
  location: string,
  issues: ValidationIssue[],
  limits: { maxMapId: number; maxCommonEventId: number; maxTroopId: number; maxSwitchId: number; maxVariableId: number }
) {
  if (!Array.isArray(list) || list.length === 0) {
    issues.push({
      severity: "error",
      category: "events",
      location,
      message: "Command list is empty (must end with { code: 0, indent: 0, parameters: [] })",
    });
    return;
  }

  const last = list[list.length - 1];
  if (last.code !== 0 || last.indent !== 0) {
    issues.push({
      severity: "error",
      category: "events",
      location,
      message: `Command list must end with code 0 at indent 0 (found code ${last.code}, indent ${last.indent})`,
    });
  }

  let openChoices = 0;
  let openIfs = 0;
  let openLoops = 0;
  let openBattles = 0;

  for (let i = 0; i < list.length; i++) {
    const cmd = list[i];
    if (typeof cmd.code !== "number" || typeof cmd.indent !== "number" || cmd.indent < 0) {
      issues.push({
        severity: "error",
        category: "events",
        location: `${location}[${i}]`,
        message: `Malformed command entry: ${JSON.stringify(cmd)}`,
      });
      continue;
    }

    if (cmd.code === 102) openChoices++;
    else if (cmd.code === 404) openChoices--;
    else if (cmd.code === 111) openIfs++;
    else if (cmd.code === 412) openIfs--;
    else if (cmd.code === 112) openLoops++;
    else if (cmd.code === 413) openLoops--;
    else if (cmd.code === 601) openBattles++;
    else if (cmd.code === 604) openBattles--;

    const p = cmd.parameters ?? [];
    if (cmd.code === 201 && Number(p[0]) === 0) {
      const targetMapId = Number(p[1]);
      if (targetMapId < 1 || targetMapId > limits.maxMapId) {
        issues.push({
          severity: "error",
          category: "references",
          location: `${location}[${i}]`,
          message: `Transfer Player references invalid mapId ${targetMapId}`,
        });
      }
    } else if (cmd.code === 117) {
      const ceId = Number(p[0]);
      if (ceId < 1 || ceId > limits.maxCommonEventId) {
        issues.push({
          severity: "error",
          category: "references",
          location: `${location}[${i}]`,
          message: `Common Event call references invalid commonEventId ${ceId}`,
        });
      }
    } else if (cmd.code === 301 && Number(p[0]) === 0) {
      const troopId = Number(p[1]);
      if (troopId < 1 || troopId > limits.maxTroopId) {
        issues.push({
          severity: "error",
          category: "references",
          location: `${location}[${i}]`,
          message: `Battle Processing references invalid troopId ${troopId}`,
        });
      }
    } else if (cmd.code === 121) {
      const sEnd = Number(p[1]);
      if (sEnd > limits.maxSwitchId) {
        issues.push({
          severity: "warning",
          category: "references",
          location: `${location}[${i}]`,
          message: `Control Switches references switch ${sEnd} beyond System.json switches max (${limits.maxSwitchId})`,
        });
      }
    } else if (cmd.code === 122) {
      const vEnd = Number(p[1]);
      if (vEnd > limits.maxVariableId) {
        issues.push({
          severity: "warning",
          category: "references",
          location: `${location}[${i}]`,
          message: `Control Variables references variable ${vEnd} beyond System.json variables max (${limits.maxVariableId})`,
        });
      }
    }
  }

  if (openChoices !== 0) {
    issues.push({
      severity: "error",
      category: "events",
      location,
      message: `Unbalanced Show Choices (102/404) block delta: ${openChoices}`,
    });
  }
  if (openIfs !== 0) {
    issues.push({
      severity: "error",
      category: "events",
      location,
      message: `Unbalanced Conditional Branch (111/412) block delta: ${openIfs}`,
    });
  }
  if (openLoops !== 0) {
    issues.push({
      severity: "error",
      category: "events",
      location,
      message: `Unbalanced Loop (112/413) block delta: ${openLoops}`,
    });
  }
  if (openBattles !== 0) {
    issues.push({
      severity: "error",
      category: "events",
      location,
      message: `Unbalanced Battle Processing (601/604) block delta: ${openBattles}`,
    });
  }
}

export async function validateProject(
  projectRoot: string,
  options: { checkAssets?: boolean } = {}
) {
  const { checkAssets = true } = options;
  const issues: ValidationIssue[] = [];

  // Load all databases
  const dbs = {} as Record<DatabaseType, Array<Record<string, any> | null>>;
  for (const [dbType, fileName] of Object.entries(DATABASE_FILES) as Array<[DatabaseType, string]>) {
    try {
      const arr = await readJson<Array<Record<string, any> | null>>(
        path.join(projectRoot, "data", fileName)
      );
      if (!Array.isArray(arr) || arr[0] !== null) {
        issues.push({
          severity: "error",
          category: "database",
          location: `data/${fileName}`,
          message: "Database file must be a 1-indexed array with index 0 === null",
        });
      }
      dbs[dbType] = Array.isArray(arr) ? arr : [null];
    } catch (err) {
      issues.push({
        severity: "error",
        category: "database",
        location: `data/${fileName}`,
        message: `Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`,
      });
      dbs[dbType] = [null];
    }
  }

  let system: Record<string, any> = {};
  try {
    system = await readJson<Record<string, any>>(path.join(projectRoot, "data", "System.json"));
  } catch (err) {
    issues.push({
      severity: "error",
      category: "system",
      location: "data/System.json",
      message: `Failed to parse System.json: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  let mapInfos: Array<MapInfo | null> = [null];
  try {
    mapInfos = await readJson<Array<MapInfo | null>>(path.join(projectRoot, "data", "MapInfos.json"));
  } catch (err) {
    issues.push({
      severity: "error",
      category: "maps",
      location: "data/MapInfos.json",
      message: `Failed to parse MapInfos.json: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  const assets = checkAssets
    ? {
        characters: await collectAssetSet(projectRoot, "img/characters"),
        faces: await collectAssetSet(projectRoot, "img/faces"),
        sv_actors: await collectAssetSet(projectRoot, "img/sv_actors"),
        enemies: await collectAssetSet(projectRoot, "img/enemies"),
        tilesets: await collectAssetSet(projectRoot, "img/tilesets"),
        battlebacks1: await collectAssetSet(projectRoot, "img/battlebacks1"),
        battlebacks2: await collectAssetSet(projectRoot, "img/battlebacks2"),
        parallaxes: await collectAssetSet(projectRoot, "img/parallaxes"),
        bgm: await collectAssetSet(projectRoot, "audio/bgm"),
        bgs: await collectAssetSet(projectRoot, "audio/bgs"),
        me: await collectAssetSet(projectRoot, "audio/me"),
        se: await collectAssetSet(projectRoot, "audio/se"),
        effects: await collectAssetSet(projectRoot, "effects"),
      }
    : null;

  const maxSwitchId = Math.max(0, (system.switches?.length ?? 1) - 1);
  const maxVariableId = Math.max(0, (system.variables?.length ?? 1) - 1);
  const maxCommonEventId = Math.max(0, dbs.common_events.length - 1);
  const maxTroopId = Math.max(0, dbs.troops.length - 1);
  const maxMapId = Math.max(0, mapInfos.length - 1);

  const limits = { maxMapId, maxCommonEventId, maxTroopId, maxSwitchId, maxVariableId };

  // Validate Actors
  for (let i = 1; i < dbs.actors.length; i++) {
    const a = dbs.actors[i];
    if (!a || !a.name) continue;
    if (!dbs.classes[a.classId]) {
      issues.push({
        severity: "error",
        category: "references",
        location: `Actors[${i}] (${a.name})`,
        message: `Invalid classId ${a.classId}`,
      });
    }
    if (assets) {
      if (a.characterName && !assets.characters.has(a.characterName)) {
        issues.push({
          severity: "warning",
          category: "assets",
          location: `Actors[${i}] (${a.name})`,
          message: `Missing character graphic: img/characters/${a.characterName}.png`,
        });
      }
      if (a.faceName && !assets.faces.has(a.faceName)) {
        issues.push({
          severity: "warning",
          category: "assets",
          location: `Actors[${i}] (${a.name})`,
          message: `Missing face graphic: img/faces/${a.faceName}.png`,
        });
      }
    }
  }

  // Validate Classes learnings
  for (let i = 1; i < dbs.classes.length; i++) {
    const c = dbs.classes[i];
    if (!c) continue;
    for (const l of c.learnings ?? []) {
      if (!dbs.skills[l.skillId]) {
        issues.push({
          severity: "error",
          category: "references",
          location: `Classes[${i}] (${c.name})`,
          message: `Learning references invalid skillId ${l.skillId}`,
        });
      }
    }
  }

  // Validate Enemies & Troops
  for (let i = 1; i < dbs.enemies.length; i++) {
    const e = dbs.enemies[i];
    if (!e || !e.name) continue;
    if (assets && e.battlerName && !assets.enemies.has(e.battlerName)) {
      issues.push({
        severity: "warning",
        category: "assets",
        location: `Enemies[${i}] (${e.name})`,
        message: `Missing enemy battler: img/enemies/${e.battlerName}.png`,
      });
    }
  }

  for (let i = 1; i < dbs.troops.length; i++) {
    const t = dbs.troops[i];
    if (!t) continue;
    for (const m of t.members ?? []) {
      if (!dbs.enemies[m.enemyId]) {
        issues.push({
          severity: "error",
          category: "references",
          location: `Troops[${i}] (${t.name})`,
          message: `Troop member references invalid enemyId ${m.enemyId}`,
        });
      }
    }
    for (let pIdx = 0; pIdx < (t.pages ?? []).length; pIdx++) {
      validateCommandList(t.pages[pIdx].list, `Troops[${i}].pages[${pIdx}]`, issues, limits);
    }
  }

  // Validate Common Events
  for (let i = 1; i < dbs.common_events.length; i++) {
    const ce = dbs.common_events[i];
    if (!ce) continue;
    validateCommandList(ce.list, `CommonEvents[${i}]`, issues, limits);
  }

  // Validate Animations assets
  if (assets) {
    for (let i = 1; i < dbs.animations.length; i++) {
      const anim = dbs.animations[i];
      if (!anim || !anim.effectName) continue;
      if (!assets.effects.has(anim.effectName)) {
        issues.push({
          severity: "warning",
          category: "assets",
          location: `Animations[${i}] (${anim.name})`,
          message: `Missing Effekseer effect: effects/${anim.effectName}.efkefc`,
        });
      }
    }
  }

  // Validate System startMapId
  if (system.startMapId && !mapInfos[system.startMapId]) {
    issues.push({
      severity: "error",
      category: "system",
      location: "System.json",
      message: `startMapId ${system.startMapId} does not exist in MapInfos.json`,
    });
  }

  // Validate Maps
  for (let i = 1; i < mapInfos.length; i++) {
    const info = mapInfos[i];
    if (!info) continue;
    if (info.parentId !== 0 && !mapInfos[info.parentId]) {
      issues.push({
        severity: "error",
        category: "maps",
        location: `MapInfos[${i}]`,
        message: `parentId ${info.parentId} does not exist`,
      });
    }
    const fileName = formatMapFilename(info.id);
    let map: MapData;
    try {
      map = await readJson<MapData>(path.join(projectRoot, "data", fileName));
    } catch {
      issues.push({
        severity: "error",
        category: "maps",
        location: `data/${fileName}`,
        message: `Map listed in MapInfos.json is missing or unreadable`,
      });
      continue;
    }

    const expectedLen = map.width * map.height * 6;
    if (map.data.length !== expectedLen) {
      issues.push({
        severity: "error",
        category: "maps",
        location: `data/${fileName}`,
        message: `Map data length ${map.data.length} !== width*height*6 (${expectedLen})`,
      });
    }
    if (!dbs.tilesets[map.tilesetId]) {
      issues.push({
        severity: "error",
        category: "references",
        location: `data/${fileName}`,
        message: `Invalid tilesetId ${map.tilesetId}`,
      });
    }
    for (const enc of map.encounterList ?? []) {
      if (!dbs.troops[enc.troopId]) {
        issues.push({
          severity: "error",
          category: "references",
          location: `data/${fileName}`,
          message: `Encounter references invalid troopId ${enc.troopId}`,
        });
      }
    }

    for (const ev of map.events ?? []) {
      if (!ev) continue;
      if (ev.x < 0 || ev.x >= map.width || ev.y < 0 || ev.y >= map.height) {
        issues.push({
          severity: "error",
          category: "events",
          location: `${fileName} Event[${ev.id}] (${ev.name})`,
          message: `Event position (${ev.x}, ${ev.y}) out of map bounds (${map.width}x${map.height})`,
        });
      }
      for (let pIdx = 0; pIdx < ev.pages.length; pIdx++) {
        const page = ev.pages[pIdx];
        if (assets && page.image.characterName && !assets.characters.has(page.image.characterName)) {
          issues.push({
            severity: "warning",
            category: "assets",
            location: `${fileName} Event[${ev.id}].pages[${pIdx}]`,
            message: `Missing character sprite: img/characters/${page.image.characterName}.png`,
          });
        }
        validateCommandList(
          page.list,
          `${fileName} Event[${ev.id}].pages[${pIdx}]`,
          issues,
          limits
        );
      }
    }
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  return {
    valid: errors.length === 0,
    errorCount: errors.length,
    warningCount: warnings.length,
    issues,
  };
}

export interface SearchHit {
  source: string;
  location: string;
  matchType: string;
  preview: string;
}

export async function searchProject(
  projectRoot: string,
  options: {
    query?: string;
    switchId?: number;
    variableId?: number;
    commandCode?: number;
    itemId?: number;
    skillId?: number;
    mapId?: number;
    limit?: number;
  }
): Promise<{ totalHits: number; truncated: boolean; hits: SearchHit[] }> {
  const { query, switchId, variableId, commandCode, itemId, skillId, mapId, limit = 100 } = options;
  const q = query?.toLowerCase();
  const hits: SearchHit[] = [];

  const addHit = (hit: SearchHit) => {
    hits.push(hit);
  };

  const scanCommandList = (list: EventCommand[], source: string, locPrefix: string) => {
    for (let i = 0; i < list.length; i++) {
      const cmd = list[i];
      const p = cmd.parameters ?? [];
      if (commandCode !== undefined && cmd.code === commandCode) {
        addHit({
          source,
          location: `${locPrefix}[${i}]`,
          matchType: `commandCode:${commandCode}`,
          preview: JSON.stringify(cmd).slice(0, 160),
        });
      }
      if (switchId !== undefined) {
        const hitSwitch =
          (cmd.code === 121 && switchId >= Number(p[0]) && switchId <= Number(p[1])) ||
          (cmd.code === 111 && Number(p[0]) === 0 && Number(p[1]) === switchId);
        if (hitSwitch) {
          addHit({
            source,
            location: `${locPrefix}[${i}]`,
            matchType: `switch:${switchId}`,
            preview: JSON.stringify(cmd).slice(0, 160),
          });
        }
      }
      if (variableId !== undefined) {
        const hitVar =
          (cmd.code === 122 && variableId >= Number(p[0]) && variableId <= Number(p[1])) ||
          (cmd.code === 111 && Number(p[0]) === 1 && Number(p[1]) === variableId) ||
          (cmd.code === 103 && Number(p[0]) === variableId) ||
          (cmd.code === 104 && Number(p[0]) === variableId);
        if (hitVar) {
          addHit({
            source,
            location: `${locPrefix}[${i}]`,
            matchType: `variable:${variableId}`,
            preview: JSON.stringify(cmd).slice(0, 160),
          });
        }
      }
      if (itemId !== undefined) {
        const hitItem =
          (cmd.code === 126 && Number(p[0]) === itemId) ||
          (cmd.code === 111 && Number(p[0]) === 8 && Number(p[1]) === itemId) ||
          ((cmd.code === 302 || cmd.code === 605) && Number(p[0]) === 0 && Number(p[1]) === itemId);
        if (hitItem) {
          addHit({
            source,
            location: `${locPrefix}[${i}]`,
            matchType: `item:${itemId}`,
            preview: JSON.stringify(cmd).slice(0, 160),
          });
        }
      }
      if (skillId !== undefined) {
        const hitSkill =
          (cmd.code === 318 && Number(p[3]) === skillId) ||
          (cmd.code === 111 && Number(p[0]) === 4 && Number(p[2]) === 3 && Number(p[3]) === skillId);
        if (hitSkill) {
          addHit({
            source,
            location: `${locPrefix}[${i}]`,
            matchType: `skill:${skillId}`,
            preview: JSON.stringify(cmd).slice(0, 160),
          });
        }
      }
      if (mapId !== undefined && cmd.code === 201 && Number(p[0]) === 0 && Number(p[1]) === mapId) {
        addHit({
          source,
          location: `${locPrefix}[${i}]`,
          matchType: `transferToMap:${mapId}`,
          preview: JSON.stringify(cmd).slice(0, 160),
        });
      }
      if (q) {
        const serialized = JSON.stringify(p).toLowerCase();
        if (serialized.includes(q)) {
          addHit({
            source,
            location: `${locPrefix}[${i}]`,
            matchType: `text:${query}`,
            preview: `code ${cmd.code}: ${JSON.stringify(p).slice(0, 140)}`,
          });
        }
      }
    }
  };

  // Scan databases for text / notetag / skill / commonEvent switch
  for (const [dbType, fileName] of Object.entries(DATABASE_FILES) as Array<[DatabaseType, string]>) {
    const arr = await readJson<Array<Record<string, any> | null>>(
      path.join(projectRoot, "data", fileName)
    ).catch(() => []);
    for (let i = 1; i < arr.length; i++) {
      const rec = arr[i];
      if (!rec) continue;
      if (q) {
        const text = `${rec.name ?? ""} ${rec.description ?? ""} ${rec.note ?? ""}`.toLowerCase();
        if (text.includes(q)) {
          addHit({
            source: fileName,
            location: `${dbType}[${i}]`,
            matchType: `text:${query}`,
            preview: `${rec.name ?? ""} | ${String(rec.note ?? "").slice(0, 80)}`,
          });
        }
      }
      if (dbType === "common_events") {
        if (switchId !== undefined && rec.trigger > 0 && rec.switchId === switchId) {
          addHit({
            source: fileName,
            location: `common_events[${i}]`,
            matchType: `switch:${switchId}`,
            preview: `CommonEvent trigger switch (${rec.name})`,
          });
        }
        scanCommandList(rec.list ?? [], fileName, `common_events[${i}].list`);
      }
      if (dbType === "troops") {
        for (let pIdx = 0; pIdx < (rec.pages ?? []).length; pIdx++) {
          const page = rec.pages[pIdx];
          if (switchId !== undefined && page.conditions?.switchValid && page.conditions.switchId === switchId) {
            addHit({
              source: fileName,
              location: `troops[${i}].pages[${pIdx}].conditions`,
              matchType: `switch:${switchId}`,
              preview: `Troop condition switch (${rec.name})`,
            });
          }
          scanCommandList(page.list ?? [], fileName, `troops[${i}].pages[${pIdx}].list`);
        }
      }
    }
  }

  // Scan maps
  const mapInfos = await readJson<Array<MapInfo | null>>(
    path.join(projectRoot, "data", "MapInfos.json")
  ).catch(() => []);

  for (const info of mapInfos) {
    if (!info) continue;
    const fileName = formatMapFilename(info.id);
    const map = await readJson<MapData>(path.join(projectRoot, "data", fileName)).catch(() => null);
    if (!map) continue;

    if (q && (`${info.name} ${map.displayName} ${map.note}`).toLowerCase().includes(q)) {
      addHit({
        source: fileName,
        location: `map[${info.id}]`,
        matchType: `text:${query}`,
        preview: `${info.name} (${map.displayName})`,
      });
    }

    for (const ev of map.events ?? []) {
      if (!ev) continue;
      if (q && (`${ev.name} ${ev.note}`).toLowerCase().includes(q)) {
        addHit({
          source: fileName,
          location: `event[${ev.id}]`,
          matchType: `text:${query}`,
          preview: `${ev.name} @ (${ev.x},${ev.y})`,
        });
      }
      for (let pIdx = 0; pIdx < ev.pages.length; pIdx++) {
        const page = ev.pages[pIdx];
        const c = page.conditions;
        if (
          switchId !== undefined &&
          ((c.switch1Valid && c.switch1Id === switchId) || (c.switch2Valid && c.switch2Id === switchId))
        ) {
          addHit({
            source: fileName,
            location: `event[${ev.id}].pages[${pIdx}].conditions`,
            matchType: `switch:${switchId}`,
            preview: `${ev.name} page ${pIdx} condition`,
          });
        }
        if (variableId !== undefined && c.variableValid && c.variableId === variableId) {
          addHit({
            source: fileName,
            location: `event[${ev.id}].pages[${pIdx}].conditions`,
            matchType: `variable:${variableId}`,
            preview: `${ev.name} page ${pIdx} condition >= ${c.variableValue}`,
          });
        }
        if (itemId !== undefined && c.itemValid && c.itemId === itemId) {
          addHit({
            source: fileName,
            location: `event[${ev.id}].pages[${pIdx}].conditions`,
            matchType: `item:${itemId}`,
            preview: `${ev.name} page ${pIdx} condition`,
          });
        }
        scanCommandList(page.list, fileName, `event[${ev.id}].pages[${pIdx}].list`);
      }
    }
  }

  return {
    totalHits: hits.length,
    truncated: hits.length > limit,
    hits: hits.slice(0, limit),
  };
}
