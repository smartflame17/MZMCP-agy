export interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export function toolOk(data: unknown): ToolResult {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return {
    content: [{ type: "text", text }],
  };
}

export function toolError(err: unknown): ToolResult {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err);
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

export async function runTool(fn: () => Promise<unknown>): Promise<ToolResult> {
  try {
    const result = await fn();
    return toolOk(result);
  } catch (err) {
    return toolError(err);
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Recursively merges plain objects; arrays and primitives replace target values.
 */
export function deepMerge<T>(target: T, patch: Record<string, unknown>): T {
  if (!isPlainObject(target)) {
    return patch as unknown as T;
  }
  const out: Record<string, unknown> = { ...target };
  for (const [key, val] of Object.entries(patch)) {
    if (val === undefined) continue;
    if (isPlainObject(val) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key], val);
    } else {
      out[key] = structuredClone(val);
    }
  }
  return out as T;
}

export function formatMapFilename(mapId: number): string {
  return `Map${String(mapId).padStart(3, "0")}.json`;
}
