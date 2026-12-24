import path from "node:path";
import { getProjectFormatLevel, readJson, writeJsonAtomic } from "../core/jsonStore.js";
import { deepMerge } from "../core/toolUtils.js";
import {
  SYSTEM_SECTION_KEYS,
  SystemSection,
  SystemTypeArrayKey,
} from "../schemas/system.js";

function systemPath(projectRoot: string): string {
  return path.join(projectRoot, "data", "System.json");
}

export async function readSystem(projectRoot: string): Promise<Record<string, any>> {
  return readJson<Record<string, any>>(systemPath(projectRoot));
}

export async function writeSystem(
  projectRoot: string,
  system: Record<string, any>
): Promise<void> {
  system.versionId = Math.floor(10000000 + Math.random() * 89999999);
  const formatLevel = await getProjectFormatLevel(projectRoot);
  await writeJsonAtomic(systemPath(projectRoot), system, formatLevel);
}

export async function getSystemSection(
  projectRoot: string,
  section: SystemSection = "general"
): Promise<Record<string, unknown>> {
  const sys = await readSystem(projectRoot);
  if (section === "all") return sys;
  const keys = SYSTEM_SECTION_KEYS[section];
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (k in sys) out[k] = sys[k];
  }
  return out;
}

export async function updateSystem(
  projectRoot: string,
  patch: Record<string, unknown>,
  syncPackageJson = false
): Promise<{ updatedKeys: string[]; versionId: number }> {
  const sys = await readSystem(projectRoot);
  const merged = deepMerge(sys, patch);
  await writeSystem(projectRoot, merged);

  if (syncPackageJson) {
    const pkgPath = path.join(projectRoot, "package.json");
    try {
      const pkg = await readJson<Record<string, any>>(pkgPath);
      pkg.window = pkg.window ?? {};
      if (typeof patch.gameTitle === "string") {
        pkg.window.title = patch.gameTitle;
      }
      if (patch.advanced && typeof patch.advanced === "object") {
        const adv = patch.advanced as Record<string, unknown>;
        if (typeof adv.screenWidth === "number") pkg.window.width = adv.screenWidth;
        if (typeof adv.screenHeight === "number") pkg.window.height = adv.screenHeight;
      }
      await writeJsonAtomic(pkgPath, pkg, 2);
    } catch {
      // package.json optional
    }
  }

  return {
    updatedKeys: Object.keys(patch),
    versionId: merged.versionId,
  };
}

export async function manageNamedSlots(
  projectRoot: string,
  field: "switches" | "variables",
  action: "list" | "set" | "resize",
  options: {
    includeEmpty?: boolean;
    startId?: number;
    endId?: number;
    entries?: Record<string, string>;
    newMax?: number;
  } = {}
) {
  const sys = await readSystem(projectRoot);
  const arr: string[] = Array.isArray(sys[field]) ? [...sys[field]] : [""];
  if (arr.length === 0) arr.push("");
  arr[0] = "";

  if (action === "list") {
    const start = Math.max(1, options.startId ?? 1);
    const end = Math.min(arr.length - 1, options.endId ?? arr.length - 1);
    const items: Array<{ id: number; name: string }> = [];
    for (let i = start; i <= end; i++) {
      const name = arr[i] ?? "";
      if (!options.includeEmpty && name.trim() === "") continue;
      items.push({ id: i, name });
    }
    return {
      field,
      maxId: arr.length - 1,
      items,
    };
  }

  if (action === "resize") {
    const newMax = options.newMax;
    if (newMax === undefined || newMax < 1 || newMax > 5000) {
      throw new Error("newMax must be between 1 and 5000");
    }
    const previousMax = arr.length - 1;
    while (arr.length <= newMax) arr.push("");
    arr.length = newMax + 1;
    sys[field] = arr;
    await writeSystem(projectRoot, sys);
    return { field, previousMax, newMax };
  }

  // set
  const entries = options.entries ?? {};
  const updated: Array<{ id: number; name: string }> = [];
  for (const [idStr, name] of Object.entries(entries)) {
    const id = Number(idStr);
    if (!Number.isInteger(id) || id < 1 || id > 5000) {
      throw new Error(`Invalid ${field} id: ${idStr}`);
    }
    while (arr.length <= id) arr.push("");
    arr[id] = String(name);
    updated.push({ id, name: String(name) });
  }
  sys[field] = arr;
  await writeSystem(projectRoot, sys);
  return { field, maxId: arr.length - 1, updated };
}

export async function manageSystemTypes(
  projectRoot: string,
  typeKey: SystemTypeArrayKey,
  action: "list" | "set" | "add" | "resize",
  options: { entries?: Record<string, string>; name?: string; newMax?: number } = {}
) {
  const sys = await readSystem(projectRoot);
  const arr: string[] = Array.isArray(sys[typeKey]) ? [...sys[typeKey]] : [""];
  if (arr.length === 0) arr.push("");
  arr[0] = "";

  if (action === "list") {
    return {
      typeKey,
      maxId: arr.length - 1,
      items: arr.slice(1).map((name, i) => ({ id: i + 1, name })),
    };
  }

  if (action === "add") {
    if (!options.name) throw new Error("name is required for action 'add'");
    arr.push(options.name);
    sys[typeKey] = arr;
    await writeSystem(projectRoot, sys);
    return { typeKey, addedId: arr.length - 1, name: options.name };
  }

  if (action === "resize") {
    const newMax = options.newMax;
    if (newMax === undefined || newMax < 1 || newMax > 999) {
      throw new Error("newMax must be between 1 and 999");
    }
    const previousMax = arr.length - 1;
    while (arr.length <= newMax) arr.push("");
    arr.length = newMax + 1;
    sys[typeKey] = arr;
    await writeSystem(projectRoot, sys);
    return { typeKey, previousMax, newMax };
  }

  // set
  const entries = options.entries ?? {};
  for (const [idStr, name] of Object.entries(entries)) {
    const id = Number(idStr);
    if (!Number.isInteger(id) || id < 1 || id > 999) {
      throw new Error(`Invalid ${typeKey} id: ${idStr}`);
    }
    while (arr.length <= id) arr.push("");
    arr[id] = String(name);
  }
  sys[typeKey] = arr;
  await writeSystem(projectRoot, sys);
  return {
    typeKey,
    maxId: arr.length - 1,
    items: arr.slice(1).map((name, i) => ({ id: i + 1, name })),
  };
}
