import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const FIXTURE_PROJECT = path.resolve(
  process.cwd(),
  "TestMZProject",
  "MCPTestProject"
);

export async function cloneTestProject(prefix = "rmmz-mcp-test-"): Promise<string> {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  // Copy data/, js/, game.rmmzproject, package.json, and asset folders
  await fs.cp(FIXTURE_PROJECT, tmpRoot, { recursive: true });
  return tmpRoot;
}

export async function removeDirSafe(dirPath: string): Promise<void> {
  await fs.rm(dirPath, { recursive: true, force: true });
}
