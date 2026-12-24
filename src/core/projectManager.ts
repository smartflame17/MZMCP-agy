import fs from "node:fs/promises";
import path from "node:path";
import { ASSET_CATEGORIES, AssetCategory, DATABASE_FILES, DatabaseType } from "./constants.js";
import { readJson } from "./jsonStore.js";

export interface ProjectSummary {
  projectPath: string;
  engineVersion: string;
  gameTitle: string;
  locale: string;
  screenWidth: number;
  screenHeight: number;
  tileSize: number;
  faceSize: number;
  iconSize: number;
  startMapId: number;
  startX: number;
  startY: number;
  counts: {
    maps: number;
    switches: number;
    variables: number;
    databases: Record<DatabaseType, { totalSlots: number; namedCount: number }>;
  };
}

export class ProjectManager {
  private activeProjectPath: string | null = null;

  constructor(initialProjectPath?: string) {
    if (initialProjectPath) {
      this.activeProjectPath = path.resolve(initialProjectPath);
    }
  }

  getActiveProject(): string | null {
    return this.activeProjectPath;
  }

  async openProject(projectPath: string): Promise<ProjectSummary> {
    const resolved = await this.validateProjectDir(projectPath);
    this.activeProjectPath = resolved;
    return this.getProjectInfo(resolved);
  }

  async resolveProject(overridePath?: string): Promise<string> {
    const target = overridePath ?? this.activeProjectPath;
    if (!target) {
      throw new Error(
        "No RPG Maker MZ project is open. Call project_open, pass projectPath, or start the server with --project <path> / RMMZ_PROJECT_PATH."
      );
    }
    return this.validateProjectDir(target);
  }

  async validateProjectDir(dirPath: string): Promise<string> {
    const resolved = path.resolve(dirPath);
    const markerPath = path.join(resolved, "game.rmmzproject");
    const systemPath = path.join(resolved, "data", "System.json");

    try {
      await fs.access(markerPath);
    } catch {
      throw new Error(
        `Not a valid RPG Maker MZ project directory (missing game.rmmzproject): ${resolved}`
      );
    }
    try {
      await fs.access(systemPath);
    } catch {
      throw new Error(
        `Not a valid RPG Maker MZ project directory (missing data/System.json): ${resolved}`
      );
    }
    return resolved;
  }

  async getProjectInfo(overridePath?: string): Promise<ProjectSummary> {
    const root = await this.resolveProject(overridePath);
    const engineVersion = (await fs.readFile(path.join(root, "game.rmmzproject"), "utf8")).trim();
    const system = await readJson<Record<string, any>>(path.join(root, "data", "System.json"));
    const mapInfos = await readJson<Array<Record<string, any> | null>>(
      path.join(root, "data", "MapInfos.json")
    );

    const dbCounts = {} as Record<DatabaseType, { totalSlots: number; namedCount: number }>;
    for (const [dbType, fileName] of Object.entries(DATABASE_FILES) as Array<
      [DatabaseType, string]
    >) {
      try {
        const arr = await readJson<Array<Record<string, any> | null>>(
          path.join(root, "data", fileName)
        );
        const items = arr.slice(1).filter((x): x is Record<string, any> => x !== null);
        const namedCount = items.filter((x) => typeof x.name === "string" && x.name.trim() !== "").length;
        dbCounts[dbType] = { totalSlots: Math.max(0, arr.length - 1), namedCount };
      } catch {
        dbCounts[dbType] = { totalSlots: 0, namedCount: 0 };
      }
    }

    const activeMaps = mapInfos.filter((m) => m !== null).length;

    return {
      projectPath: root,
      engineVersion,
      gameTitle: String(system.gameTitle ?? ""),
      locale: String(system.locale ?? ""),
      screenWidth: Number(system.advanced?.screenWidth ?? 816),
      screenHeight: Number(system.advanced?.screenHeight ?? 624),
      tileSize: Number(system.tileSize ?? 48),
      faceSize: Number(system.faceSize ?? 144),
      iconSize: Number(system.iconSize ?? 32),
      startMapId: Number(system.startMapId ?? 1),
      startX: Number(system.startX ?? 0),
      startY: Number(system.startY ?? 0),
      counts: {
        maps: activeMaps,
        switches: Math.max(0, Array.isArray(system.switches) ? system.switches.length - 1 : 0),
        variables: Math.max(0, Array.isArray(system.variables) ? system.variables.length - 1 : 0),
        databases: dbCounts,
      },
    };
  }

  async listAssets(
    overridePath?: string,
    category?: AssetCategory,
    query?: string
  ): Promise<Record<string, string[]>> {
    const root = await this.resolveProject(overridePath);
    const categories: AssetCategory[] = category
      ? [category]
      : (Object.keys(ASSET_CATEGORIES) as AssetCategory[]);
    const q = query?.toLowerCase();
    const result: Record<string, string[]> = {};

    for (const cat of categories) {
      const spec = ASSET_CATEGORIES[cat];
      const fullDir = path.join(root, spec.dir);
      try {
        const entries = await fs.readdir(fullDir, { withFileTypes: true });
        const names = new Set<string>();
        for (const entry of entries) {
          if (!entry.isFile()) continue;
          const ext = path.extname(entry.name).toLowerCase();
          if (!(spec.exts as readonly string[]).includes(ext)) continue;
          const base =
            cat === "fonts" ? entry.name : entry.name.slice(0, entry.name.length - ext.length);
          if (!q || base.toLowerCase().includes(q)) {
            names.add(base);
          }
        }
        result[cat] = Array.from(names).sort((a, b) => a.localeCompare(b));
      } catch {
        result[cat] = [];
      }
    }
    return result;
  }
}
