import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

export type JsonFormatLevel = 0 | 1 | 2;

export async function readJson<T = unknown>(filePath: string): Promise<T> {
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw) as T;
}

/**
 * Formats JSON matching RPG Maker MZ's jsonFormatLevel convention:
 * - 0: compact single-line JSON
 * - 1: MZ standard — top-level arrays place one element per line; maps split header/data/events
 * - 2: standard pretty 2-space JSON
 */
export function formatRmmzJson(data: unknown, formatLevel: JsonFormatLevel = 1): string {
  if (formatLevel === 0) {
    return JSON.stringify(data);
  }
  if (formatLevel === 2) {
    return JSON.stringify(data, null, 2);
  }
  // Level 1: MZ default formatting
  if (Array.isArray(data)) {
    const lines = data.map((item) => JSON.stringify(item));
    return `[\n${lines.join(",\n")}\n]`;
  }
  if (
    data &&
    typeof data === "object" &&
    "data" in data &&
    "events" in data &&
    Array.isArray((data as Record<string, unknown>).events)
  ) {
    const obj = data as Record<string, unknown>;
    const headerEntries: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (k === "data" || k === "events") continue;
      headerEntries.push(`${JSON.stringify(k)}:${JSON.stringify(v)}`);
    }
    const eventsArr = obj.events as unknown[];
    const eventLines = eventsArr.map((ev) => JSON.stringify(ev));
    return (
      `{\n` +
      `${headerEntries.join(",")},\n` +
      `"data":${JSON.stringify(obj.data)},\n` +
      `"events":[\n${eventLines.join(",\n")}\n]\n}`
    );
  }
  return JSON.stringify(data);
}

export async function getProjectFormatLevel(projectRoot: string): Promise<JsonFormatLevel> {
  try {
    const sys = await readJson<{ editor?: { jsonFormatLevel?: number } }>(
      path.join(projectRoot, "data", "System.json")
    );
    const lvl = sys.editor?.jsonFormatLevel;
    if (lvl === 0 || lvl === 1 || lvl === 2) return lvl;
  } catch {
    // Fallback to MZ default level 1
  }
  return 1;
}

export async function writeTextAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpName = `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  await fs.writeFile(tmpPath, content, "utf8");

  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.rename(tmpPath, filePath);
      return;
    } catch (err: unknown) {
      lastErr = err;
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "EPERM" || code === "EBUSY" || code === "EACCES") {
        await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
        continue;
      }
      break;
    }
  }
  await fs.unlink(tmpPath).catch(() => undefined);
  throw lastErr;
}

export async function writeJsonAtomic(
  filePath: string,
  data: unknown,
  formatLevel: JsonFormatLevel = 1
): Promise<void> {
  const text = formatRmmzJson(data, formatLevel);
  await writeTextAtomic(filePath, text);
}

export async function bumpSystemVersionId(projectRoot: string): Promise<number> {
  const sysPath = path.join(projectRoot, "data", "System.json");
  const sys = await readJson<Record<string, unknown>>(sysPath);
  const newVersionId = Math.floor(10000000 + Math.random() * 89999999);
  sys.versionId = newVersionId;
  const formatLevel = await getProjectFormatLevel(projectRoot);
  await writeJsonAtomic(sysPath, sys, formatLevel);
  return newVersionId;
}

export interface SnapshotInfo {
  id: string;
  createdAt: string;
  label: string;
  fileCount: number;
}

const SNAPSHOT_DIR = ".rmmz-mcp-backups";
const MAX_SNAPSHOTS = 20;

export async function createSnapshot(
  projectRoot: string,
  label = "manual"
): Promise<SnapshotInfo> {
  const now = new Date();
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "snapshot";
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const id = `${stamp}_${safeLabel}`;
  const backupRoot = path.join(projectRoot, SNAPSHOT_DIR);
  const snapDir = path.join(backupRoot, id);

  await fs.mkdir(path.join(snapDir, "data"), { recursive: true });
  await fs.mkdir(path.join(snapDir, "js"), { recursive: true });

  let fileCount = 0;

  // Copy data/*.json
  const dataDir = path.join(projectRoot, "data");
  const dataFiles = await fs.readdir(dataDir);
  for (const file of dataFiles) {
    if (file.endsWith(".json")) {
      await fs.copyFile(path.join(dataDir, file), path.join(snapDir, "data", file));
      fileCount++;
    }
  }

  // Copy js/plugins.js if present
  const pluginsJs = path.join(projectRoot, "js", "plugins.js");
  try {
    await fs.copyFile(pluginsJs, path.join(snapDir, "js", "plugins.js"));
    fileCount++;
  } catch {
    // ignore
  }

  // Copy package.json if present
  const pkgJson = path.join(projectRoot, "package.json");
  try {
    await fs.copyFile(pkgJson, path.join(snapDir, "package.json"));
    fileCount++;
  } catch {
    // ignore
  }

  const info: SnapshotInfo = {
    id,
    createdAt: now.toISOString(),
    label,
    fileCount,
  };
  await writeJsonAtomic(path.join(snapDir, "_meta.json"), info, 2);

  // Enforce retention cap
  await pruneSnapshots(backupRoot);

  return info;
}

async function pruneSnapshots(backupRoot: string): Promise<void> {
  try {
    const entries = await fs.readdir(backupRoot, { withFileTypes: true });
    const dirs = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    if (dirs.length > MAX_SNAPSHOTS) {
      const toRemove = dirs.slice(0, dirs.length - MAX_SNAPSHOTS);
      for (const d of toRemove) {
        await fs.rm(path.join(backupRoot, d), { recursive: true, force: true });
      }
    }
  } catch {
    // ignore
  }
}

export async function listSnapshots(projectRoot: string): Promise<SnapshotInfo[]> {
  const backupRoot = path.join(projectRoot, SNAPSHOT_DIR);
  try {
    const entries = await fs.readdir(backupRoot, { withFileTypes: true });
    const results: SnapshotInfo[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const metaPath = path.join(backupRoot, entry.name, "_meta.json");
      try {
        const meta = await readJson<SnapshotInfo>(metaPath);
        results.push(meta);
      } catch {
        results.push({
          id: entry.name,
          createdAt: "",
          label: entry.name,
          fileCount: 0,
        });
      }
    }
    return results.sort((a, b) => b.id.localeCompare(a.id));
  } catch {
    return [];
  }
}

export async function restoreSnapshot(
  projectRoot: string,
  snapshotId: string
): Promise<{ restoredId: string; restoredFiles: number; removedMaps: string[] }> {
  const safeId = path.basename(snapshotId);
  if (safeId !== snapshotId) {
    throw new Error(`Invalid snapshot id: ${snapshotId}`);
  }
  const snapDir = path.join(projectRoot, SNAPSHOT_DIR, safeId);
  const stat = await fs.stat(snapDir).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Snapshot not found: ${snapshotId}`);
  }

  const snapDataDir = path.join(snapDir, "data");
  const projDataDir = path.join(projectRoot, "data");
  const snapFiles = new Set((await fs.readdir(snapDataDir)).filter((f) => f.endsWith(".json")));
  const currentFiles = (await fs.readdir(projDataDir)).filter((f) => f.endsWith(".json"));

  // Remove MapXXX.json files created after the snapshot
  const removedMaps: string[] = [];
  for (const f of currentFiles) {
    if (!snapFiles.has(f) && /^Map\d{3}\.json$/i.test(f)) {
      await fs.unlink(path.join(projDataDir, f));
      removedMaps.push(f);
    }
  }

  let restoredFiles = 0;
  for (const f of snapFiles) {
    const content = await fs.readFile(path.join(snapDataDir, f), "utf8");
    await writeTextAtomic(path.join(projDataDir, f), content);
    restoredFiles++;
  }

  const snapPlugins = path.join(snapDir, "js", "plugins.js");
  try {
    const content = await fs.readFile(snapPlugins, "utf8");
    await writeTextAtomic(path.join(projectRoot, "js", "plugins.js"), content);
    restoredFiles++;
  } catch {
    // ignore
  }

  const snapPkg = path.join(snapDir, "package.json");
  try {
    const content = await fs.readFile(snapPkg, "utf8");
    await writeTextAtomic(path.join(projectRoot, "package.json"), content);
    restoredFiles++;
  } catch {
    // ignore
  }

  return { restoredId: snapshotId, restoredFiles, removedMaps };
}
