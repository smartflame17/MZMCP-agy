import path from "node:path";
import {
  bumpSystemVersionId,
  getProjectFormatLevel,
  readJson,
  writeJsonAtomic,
} from "../core/jsonStore.js";
import { deepMerge, formatMapFilename } from "../core/toolUtils.js";
import { EventCommand } from "../schemas/database.js";
import { EventDslNode } from "../schemas/eventDsl.js";
import {
  createDefaultEventPage,
  createDefaultMapEvent,
  EventPage,
  MapData,
  MapEvent,
  MapEventSchema,
} from "../schemas/map.js";
import { readDatabase, writeDatabase } from "./databaseEngine.js";
import { compileEventDsl, decompileEventCommands } from "./eventCompiler.js";

function mapPath(projectRoot: string, mapId: number): string {
  return path.join(projectRoot, "data", formatMapFilename(mapId));
}

async function readMap(projectRoot: string, mapId: number): Promise<MapData> {
  return readJson<MapData>(mapPath(projectRoot, mapId));
}

async function writeMap(projectRoot: string, mapId: number, map: MapData): Promise<void> {
  const formatLevel = await getProjectFormatLevel(projectRoot);
  await writeJsonAtomic(mapPath(projectRoot, mapId), map, formatLevel);
  await bumpSystemVersionId(projectRoot);
}

export async function listMapEvents(projectRoot: string, mapId: number) {
  const map = await readMap(projectRoot, mapId);
  const events: Array<Record<string, unknown>> = [];
  for (const ev of map.events) {
    if (!ev) continue;
    events.push({
      id: ev.id,
      name: ev.name,
      x: ev.x,
      y: ev.y,
      note: ev.note,
      pagesCount: ev.pages.length,
      triggers: ev.pages.map((p) => p.trigger),
      graphics: ev.pages.map((p) =>
        p.image.tileId > 0
          ? `tile:${p.image.tileId}`
          : p.image.characterName
            ? `${p.image.characterName}[${p.image.characterIndex}]`
            : "(none)"
      ),
    });
  }
  return { mapId, mapSize: { width: map.width, height: map.height }, count: events.length, events };
}

export async function getMapEvent(
  projectRoot: string,
  mapId: number,
  eventId: number,
  options: { format?: "dsl" | "raw"; pageIndex?: number } = {}
) {
  const { format = "dsl", pageIndex } = options;
  const map = await readMap(projectRoot, mapId);
  const ev = map.events[eventId];
  if (!ev) throw new Error(`Event ${eventId} not found on Map ${mapId}`);

  const clone = structuredClone(ev);
  const formatPage = (page: EventPage, idx: number) => ({
    pageIndex: idx,
    ...page,
    list: format === "dsl" ? decompileEventCommands(page.list) : page.list,
  });

  if (pageIndex !== undefined) {
    if (pageIndex < 0 || pageIndex >= clone.pages.length) {
      throw new Error(`pageIndex ${pageIndex} out of range (0..${clone.pages.length - 1})`);
    }
    return {
      mapId,
      id: clone.id,
      name: clone.name,
      note: clone.note,
      x: clone.x,
      y: clone.y,
      format,
      page: formatPage(clone.pages[pageIndex], pageIndex),
    };
  }

  return {
    mapId,
    id: clone.id,
    name: clone.name,
    note: clone.note,
    x: clone.x,
    y: clone.y,
    format,
    pages: clone.pages.map((p, idx) => formatPage(p, idx)),
  };
}

function buildEventPage(
  input: Record<string, unknown>,
  basePage: EventPage = createDefaultEventPage()
): EventPage {
  const { commands, list, ...rest } = input;
  const merged = deepMerge(basePage, rest);
  if (Array.isArray(commands)) {
    merged.list = compileEventDsl(commands as EventDslNode[]);
  } else if (Array.isArray(list)) {
    merged.list = ensureTrailingEnd(list as EventCommand[]);
  }
  return merged;
}

function ensureTrailingEnd(cmds: EventCommand[]): EventCommand[] {
  const copy = cmds.map((c) => ({ ...c }));
  if (copy.length === 0 || copy[copy.length - 1].code !== 0 || copy[copy.length - 1].indent !== 0) {
    copy.push({ code: 0, indent: 0, parameters: [] });
  }
  return copy;
}

export async function createMapEvent(
  projectRoot: string,
  mapId: number,
  options: {
    x: number;
    y: number;
    name?: string;
    note?: string;
    id?: number;
    pages?: Array<Record<string, unknown>>;
  }
) {
  const map = await readMap(projectRoot, mapId);
  if (options.x < 0 || options.x >= map.width || options.y < 0 || options.y >= map.height) {
    throw new Error(
      `Event coordinates (${options.x}, ${options.y}) out of bounds for map ${mapId} (${map.width}x${map.height})`
    );
  }
  if (map.events.length === 0) map.events.push(null);

  let eventId = options.id;
  if (eventId !== undefined) {
    if (eventId < 1) throw new Error("eventId must be >= 1");
    while (map.events.length <= eventId) map.events.push(null);
  } else {
    // Reuse first null slot >= 1, or append
    for (let i = 1; i < map.events.length; i++) {
      if (map.events[i] === null) {
        eventId = i;
        break;
      }
    }
    if (eventId === undefined) eventId = map.events.length;
  }

  const ev: MapEvent = createDefaultMapEvent(eventId, options.x, options.y, options.name);
  if (options.note !== undefined) ev.note = options.note;
  if (options.pages && options.pages.length > 0) {
    ev.pages = options.pages.map((p) => buildEventPage(p));
  }

  const validated = MapEventSchema.parse(ev);
  map.events[eventId] = validated;
  await writeMap(projectRoot, mapId, map);

  return {
    mapId,
    eventId,
    name: validated.name,
    x: validated.x,
    y: validated.y,
    pagesCount: validated.pages.length,
  };
}

export async function updateMapEvent(
  projectRoot: string,
  mapId: number,
  eventId: number,
  options: {
    name?: string;
    note?: string;
    x?: number;
    y?: number;
    replacePages?: Array<Record<string, unknown>>;
    updatePage?: { pageIndex: number; patch: Record<string, unknown> };
    addPage?: Record<string, unknown>;
    deletePageIndex?: number;
  }
) {
  const map = await readMap(projectRoot, mapId);
  const ev = map.events[eventId];
  if (!ev) throw new Error(`Event ${eventId} not found on Map ${mapId}`);

  if (options.name !== undefined) ev.name = options.name;
  if (options.note !== undefined) ev.note = options.note;
  if (options.x !== undefined) {
    if (options.x < 0 || options.x >= map.width) throw new Error(`x ${options.x} out of bounds`);
    ev.x = options.x;
  }
  if (options.y !== undefined) {
    if (options.y < 0 || options.y >= map.height) throw new Error(`y ${options.y} out of bounds`);
    ev.y = options.y;
  }

  if (options.replacePages) {
    if (options.replacePages.length === 0) throw new Error("An event must have at least 1 page");
    ev.pages = options.replacePages.map((p) => buildEventPage(p));
  }
  if (options.updatePage) {
    const { pageIndex, patch } = options.updatePage;
    if (pageIndex < 0 || pageIndex >= ev.pages.length) {
      throw new Error(`pageIndex ${pageIndex} out of range (0..${ev.pages.length - 1})`);
    }
    ev.pages[pageIndex] = buildEventPage(patch, ev.pages[pageIndex]);
  }
  if (options.addPage) {
    ev.pages.push(buildEventPage(options.addPage));
  }
  if (options.deletePageIndex !== undefined) {
    if (ev.pages.length <= 1) throw new Error("Cannot delete the only page of an event");
    if (options.deletePageIndex < 0 || options.deletePageIndex >= ev.pages.length) {
      throw new Error(`deletePageIndex ${options.deletePageIndex} out of range`);
    }
    ev.pages.splice(options.deletePageIndex, 1);
  }

  map.events[eventId] = MapEventSchema.parse(ev);
  await writeMap(projectRoot, mapId, map);

  return {
    mapId,
    eventId,
    name: ev.name,
    x: ev.x,
    y: ev.y,
    pagesCount: ev.pages.length,
  };
}

export async function deleteMapEvent(projectRoot: string, mapId: number, eventId: number) {
  const map = await readMap(projectRoot, mapId);
  if (eventId < 1 || eventId >= map.events.length || !map.events[eventId]) {
    throw new Error(`Event ${eventId} not found on Map ${mapId}`);
  }
  const deletedName = map.events[eventId]!.name;
  map.events[eventId] = null;
  while (map.events.length > 1 && map.events[map.events.length - 1] === null) {
    map.events.pop();
  }
  await writeMap(projectRoot, mapId, map);
  return { mapId, deletedEventId: eventId, deletedName };
}

export type CommandTarget =
  | { kind: "map_event"; mapId: number; eventId: number; pageIndex?: number }
  | { kind: "common_event"; commonEventId: number }
  | { kind: "troop_page"; troopId: number; pageIndex?: number };

export async function editCommandList(
  projectRoot: string,
  target: CommandTarget,
  options: {
    mode: "replace" | "append" | "insert_at" | "delete_range";
    commands?: EventDslNode[];
    rawCommands?: EventCommand[];
    index?: number;
    deleteCount?: number;
  }
) {
  const compileIncoming = (): EventCommand[] => {
    if (options.commands) {
      return compileEventDsl(options.commands, { includeTrailingEnd: false });
    }
    if (options.rawCommands) {
      return options.rawCommands.filter((c, idx, arr) => !(idx === arr.length - 1 && c.code === 0 && c.indent === 0));
    }
    return [];
  };

  const applyEdit = (existing: EventCommand[]): EventCommand[] => {
    // Strip terminal code:0 at indent 0
    const body =
      existing.length > 0 &&
      existing[existing.length - 1].code === 0 &&
      existing[existing.length - 1].indent === 0
        ? existing.slice(0, -1)
        : [...existing];

    if (options.mode === "replace") {
      const next = compileIncoming();
      return [...next, { code: 0, indent: 0, parameters: [] }];
    }
    if (options.mode === "append") {
      const next = compileIncoming();
      return [...body, ...next, { code: 0, indent: 0, parameters: [] }];
    }
    if (options.mode === "insert_at") {
      const idx = Math.max(0, Math.min(body.length, options.index ?? body.length));
      const next = compileIncoming();
      body.splice(idx, 0, ...next);
      return [...body, { code: 0, indent: 0, parameters: [] }];
    }
    // delete_range
    const idx = Math.max(0, Math.min(body.length, options.index ?? 0));
    const count = Math.max(0, options.deleteCount ?? 1);
    body.splice(idx, count);
    return [...body, { code: 0, indent: 0, parameters: [] }];
  };

  if (target.kind === "map_event") {
    const map = await readMap(projectRoot, target.mapId);
    const ev = map.events[target.eventId];
    if (!ev) throw new Error(`Event ${target.eventId} not found on Map ${target.mapId}`);
    const pageIndex = target.pageIndex ?? 0;
    if (!ev.pages[pageIndex]) throw new Error(`Page ${pageIndex} not found on Event ${target.eventId}`);
    ev.pages[pageIndex].list = applyEdit(ev.pages[pageIndex].list);
    await writeMap(projectRoot, target.mapId, map);
    return {
      target,
      commandCount: ev.pages[pageIndex].list.length,
      decompiledPreview: decompileEventCommands(ev.pages[pageIndex].list),
    };
  }

  if (target.kind === "common_event") {
    const arr = await readDatabase(projectRoot, "common_events");
    const ce = arr[target.commonEventId];
    if (!ce) throw new Error(`CommonEvent ${target.commonEventId} not found`);
    ce.list = applyEdit(ce.list ?? []);
    await writeDatabase(projectRoot, "common_events", arr);
    return {
      target,
      commandCount: ce.list.length,
      decompiledPreview: decompileEventCommands(ce.list),
    };
  }

  // troop_page
  const arr = await readDatabase(projectRoot, "troops");
  const troop = arr[target.troopId];
  if (!troop) throw new Error(`Troop ${target.troopId} not found`);
  const pageIndex = target.pageIndex ?? 0;
  if (!troop.pages?.[pageIndex]) throw new Error(`Page ${pageIndex} not found on Troop ${target.troopId}`);
  troop.pages[pageIndex].list = applyEdit(troop.pages[pageIndex].list ?? []);
  await writeDatabase(projectRoot, "troops", arr);
  return {
    target,
    commandCount: troop.pages[pageIndex].list.length,
    decompiledPreview: decompileEventCommands(troop.pages[pageIndex].list),
  };
}
