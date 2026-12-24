import { z } from "zod";
import { AudioFileSchema, EventCommandSchema } from "./database.js";

export const MapInfoSchema = z
  .object({
    id: z.number().int().min(1),
    expanded: z.boolean(),
    name: z.string(),
    order: z.number().int(),
    parentId: z.number().int().min(0),
    scrollX: z.number(),
    scrollY: z.number(),
  })
  .passthrough();

export type MapInfo = z.infer<typeof MapInfoSchema>;

export const EncounterSchema = z
  .object({
    troopId: z.number().int().min(1),
    weight: z.number().int().min(1),
    regionSet: z.array(z.number().int().min(0).max(255)),
  })
  .passthrough();

export const MoveCommandSchema = z
  .object({
    code: z.number().int(),
    indent: z.number().int().nullable().optional(),
    parameters: z.array(z.unknown()).optional(),
  })
  .passthrough();

export const MoveRouteSchema = z
  .object({
    list: z.array(MoveCommandSchema),
    repeat: z.boolean(),
    skippable: z.boolean(),
    wait: z.boolean(),
  })
  .passthrough();

export const EventImageSchema = z
  .object({
    tileId: z.number().int(),
    characterName: z.string(),
    direction: z.number().int(),
    pattern: z.number().int(),
    characterIndex: z.number().int(),
  })
  .passthrough();

export const EventPageConditionsSchema = z
  .object({
    actorId: z.number().int(),
    actorValid: z.boolean(),
    itemId: z.number().int(),
    itemValid: z.boolean(),
    selfSwitchCh: z.string(),
    selfSwitchValid: z.boolean(),
    switch1Id: z.number().int(),
    switch1Valid: z.boolean(),
    switch2Id: z.number().int(),
    switch2Valid: z.boolean(),
    variableId: z.number().int(),
    variableValid: z.boolean(),
    variableValue: z.number().int(),
  })
  .passthrough();

export const EventPageSchema = z
  .object({
    conditions: EventPageConditionsSchema,
    directionFix: z.boolean(),
    image: EventImageSchema,
    list: z.array(EventCommandSchema),
    moveFrequency: z.number().int().min(1).max(5),
    moveRoute: MoveRouteSchema,
    moveSpeed: z.number().int().min(1).max(6),
    moveType: z.number().int().min(0).max(3),
    priorityType: z.number().int().min(0).max(2),
    stepAnime: z.boolean(),
    through: z.boolean(),
    trigger: z.number().int().min(0).max(4),
    walkAnime: z.boolean(),
  })
  .passthrough();

export const MapEventSchema = z
  .object({
    id: z.number().int().min(1),
    name: z.string(),
    note: z.string(),
    pages: z.array(EventPageSchema),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
  })
  .passthrough();

export const MapDataSchema = z
  .object({
    autoplayBgm: z.boolean(),
    autoplayBgs: z.boolean(),
    battleback1Name: z.string(),
    battleback2Name: z.string(),
    bgm: AudioFileSchema,
    bgs: AudioFileSchema,
    disableDashing: z.boolean(),
    displayName: z.string(),
    encounterList: z.array(EncounterSchema),
    encounterStep: z.number().int().min(1),
    height: z.number().int().min(1),
    note: z.string(),
    parallaxLoopX: z.boolean(),
    parallaxLoopY: z.boolean(),
    parallaxName: z.string(),
    parallaxShow: z.boolean(),
    parallaxSx: z.number().int(),
    parallaxSy: z.number().int(),
    scrollType: z.number().int().min(0).max(3),
    specifyBattleback: z.boolean(),
    tilesetId: z.number().int().min(1),
    width: z.number().int().min(1),
    data: z.array(z.number().int()),
    events: z.array(MapEventSchema.nullable()),
  })
  .passthrough();

export type EventPage = z.infer<typeof EventPageSchema>;
export type MapEvent = z.infer<typeof MapEventSchema>;
export type MapData = z.infer<typeof MapDataSchema>;
export type MoveRoute = z.infer<typeof MoveRouteSchema>;

export function createDefaultEventPage(): EventPage {
  return {
    conditions: {
      actorId: 1,
      actorValid: false,
      itemId: 1,
      itemValid: false,
      selfSwitchCh: "A",
      selfSwitchValid: false,
      switch1Id: 1,
      switch1Valid: false,
      switch2Id: 1,
      switch2Valid: false,
      variableId: 1,
      variableValid: false,
      variableValue: 0,
    },
    directionFix: false,
    image: {
      tileId: 0,
      characterName: "",
      direction: 2,
      pattern: 1,
      characterIndex: 0,
    },
    list: [{ code: 0, indent: 0, parameters: [] }],
    moveFrequency: 3,
    moveRoute: {
      list: [{ code: 0, parameters: [] }],
      repeat: true,
      skippable: false,
      wait: false,
    },
    moveSpeed: 3,
    moveType: 0,
    priorityType: 1,
    stepAnime: false,
    through: false,
    trigger: 0,
    walkAnime: true,
  };
}

export function createDefaultMapEvent(id: number, x: number, y: number, name?: string): MapEvent {
  return {
    id,
    name: name ?? `EV${String(id).padStart(3, "0")}`,
    note: "",
    pages: [createDefaultEventPage()],
    x,
    y,
  };
}

export function createDefaultMapData(options: {
  width: number;
  height: number;
  tilesetId: number;
  displayName?: string;
  defaultTileId?: number;
}): MapData {
  const { width, height, tilesetId, displayName = "", defaultTileId = 0 } = options;
  const data = new Array<number>(width * height * 6).fill(0);
  if (defaultTileId > 0) {
    const layerSize = width * height;
    for (let i = 0; i < layerSize; i++) {
      data[i] = defaultTileId;
    }
  }
  return {
    autoplayBgm: false,
    autoplayBgs: false,
    battleback1Name: "",
    battleback2Name: "",
    bgm: { name: "", pan: 0, pitch: 100, volume: 90 },
    bgs: { name: "", pan: 0, pitch: 100, volume: 90 },
    disableDashing: false,
    displayName,
    encounterList: [],
    encounterStep: 30,
    height,
    note: "",
    parallaxLoopX: false,
    parallaxLoopY: false,
    parallaxName: "",
    parallaxShow: true,
    parallaxSx: 0,
    parallaxSy: 0,
    scrollType: 0,
    specifyBattleback: false,
    tilesetId,
    width,
    data,
    events: [null],
  };
}
