export const SYSTEM_SECTIONS = [
  "general",
  "party",
  "start",
  "vehicles",
  "types",
  "sounds",
  "terms",
  "options",
  "advanced",
  "title",
  "testBattle",
  "editor",
  "all",
] as const;

export type SystemSection = (typeof SYSTEM_SECTIONS)[number];

export const SYSTEM_SECTION_KEYS: Record<Exclude<SystemSection, "all">, string[]> = {
  general: [
    "gameTitle",
    "currencyUnit",
    "locale",
    "battleSystem",
    "windowTone",
    "versionId",
    "editMapId",
    "faceSize",
    "iconSize",
    "tileSize",
  ],
  party: ["partyMembers", "magicSkills", "itemCategories", "menuCommands", "attackMotions"],
  start: ["startMapId", "startX", "startY"],
  vehicles: ["boat", "ship", "airship"],
  types: ["elements", "skillTypes", "weaponTypes", "armorTypes", "equipTypes"],
  sounds: [
    "titleBgm",
    "battleBgm",
    "victoryMe",
    "defeatMe",
    "gameoverMe",
    "sounds",
  ],
  terms: ["terms"],
  options: [
    "optAutosave",
    "optDisplayTp",
    "optDrawTitle",
    "optExtraExp",
    "optFloorDeath",
    "optFollowers",
    "optKeyItemsNumber",
    "optSideView",
    "optSlipDeath",
    "optTransparent",
    "optSplashScreen",
    "optMessageSkip",
  ],
  advanced: ["advanced"],
  title: [
    "title1Name",
    "title2Name",
    "titleBgm",
    "titleCommandWindow",
    "battleback1Name",
    "battleback2Name",
    "battlerName",
    "battlerHue",
  ],
  testBattle: ["testBattlers", "testTroopId"],
  editor: ["editor"],
};

export const TYPE_ARRAY_KEYS = [
  "elements",
  "skillTypes",
  "weaponTypes",
  "armorTypes",
  "equipTypes",
] as const;

export type SystemTypeArrayKey = (typeof TYPE_ARRAY_KEYS)[number];
