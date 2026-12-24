import { z } from "zod";
import { DatabaseType } from "../core/constants.js";

export const AudioFileSchema = z
  .object({
    name: z.string(),
    pan: z.number().int(),
    pitch: z.number().int(),
    volume: z.number().int(),
  })
  .passthrough();

export const TraitSchema = z
  .object({
    code: z.number().int(),
    dataId: z.number().int(),
    value: z.number(),
  })
  .passthrough();

export const EffectSchema = z
  .object({
    code: z.number().int(),
    dataId: z.number().int(),
    value1: z.number(),
    value2: z.number(),
  })
  .passthrough();

export const DamageSchema = z
  .object({
    critical: z.boolean(),
    elementId: z.number().int(),
    formula: z.string(),
    type: z.number().int(),
    variance: z.number().int(),
  })
  .passthrough();

export const EventCommandSchema = z
  .object({
    code: z.number().int(),
    indent: z.number().int(),
    parameters: z.array(z.unknown()),
  })
  .passthrough();

export type EventCommand = z.infer<typeof EventCommandSchema>;
export type Trait = z.infer<typeof TraitSchema>;
export type Effect = z.infer<typeof EffectSchema>;
export type AudioFile = z.infer<typeof AudioFileSchema>;

export const ActorSchema = z
  .object({
    id: z.number().int().min(1),
    battlerName: z.string(),
    characterIndex: z.number().int(),
    characterName: z.string(),
    classId: z.number().int(),
    equips: z.array(z.number().int()),
    faceIndex: z.number().int(),
    faceName: z.string(),
    traits: z.array(TraitSchema),
    initialLevel: z.number().int().min(1),
    maxLevel: z.number().int().min(1),
    name: z.string(),
    nickname: z.string(),
    note: z.string(),
    profile: z.string(),
  })
  .passthrough();

export const ClassSchema = z
  .object({
    id: z.number().int().min(1),
    expParams: z.array(z.number().int()).length(4),
    traits: z.array(TraitSchema),
    learnings: z.array(
      z
        .object({
          level: z.number().int().min(1),
          note: z.string(),
          skillId: z.number().int(),
        })
        .passthrough()
    ),
    name: z.string(),
    note: z.string(),
    params: z.array(z.array(z.number().int())),
  })
  .passthrough();

export const SkillSchema = z
  .object({
    id: z.number().int().min(1),
    animationId: z.number().int(),
    damage: DamageSchema,
    description: z.string(),
    effects: z.array(EffectSchema),
    hitType: z.number().int(),
    iconIndex: z.number().int(),
    message1: z.string(),
    message2: z.string(),
    messageType: z.number().int().optional(),
    mpCost: z.number().int(),
    name: z.string(),
    note: z.string(),
    occasion: z.number().int(),
    repeats: z.number().int(),
    requiredWtypeId1: z.number().int(),
    requiredWtypeId2: z.number().int(),
    scope: z.number().int(),
    speed: z.number().int(),
    stypeId: z.number().int(),
    successRate: z.number().int(),
    tpCost: z.number().int(),
    tpGain: z.number().int(),
  })
  .passthrough();

export const ItemSchema = z
  .object({
    id: z.number().int().min(1),
    animationId: z.number().int(),
    consumable: z.boolean(),
    damage: DamageSchema,
    description: z.string(),
    effects: z.array(EffectSchema),
    hitType: z.number().int(),
    iconIndex: z.number().int(),
    itypeId: z.number().int(),
    name: z.string(),
    note: z.string(),
    occasion: z.number().int(),
    price: z.number().int(),
    repeats: z.number().int(),
    scope: z.number().int(),
    speed: z.number().int(),
    successRate: z.number().int(),
    tpGain: z.number().int(),
  })
  .passthrough();

export const WeaponSchema = z
  .object({
    id: z.number().int().min(1),
    animationId: z.number().int(),
    description: z.string(),
    etypeId: z.number().int(),
    traits: z.array(TraitSchema),
    iconIndex: z.number().int(),
    name: z.string(),
    note: z.string(),
    params: z.array(z.number().int()).length(8),
    price: z.number().int(),
    wtypeId: z.number().int(),
  })
  .passthrough();

export const ArmorSchema = z
  .object({
    id: z.number().int().min(1),
    atypeId: z.number().int(),
    description: z.string(),
    etypeId: z.number().int(),
    traits: z.array(TraitSchema),
    iconIndex: z.number().int(),
    name: z.string(),
    note: z.string(),
    params: z.array(z.number().int()).length(8),
    price: z.number().int(),
  })
  .passthrough();

export const EnemySchema = z
  .object({
    id: z.number().int().min(1),
    actions: z.array(
      z
        .object({
          conditionParam1: z.number(),
          conditionParam2: z.number(),
          conditionType: z.number().int(),
          rating: z.number().int(),
          skillId: z.number().int(),
        })
        .passthrough()
    ),
    battlerHue: z.number().int(),
    battlerName: z.string(),
    dropItems: z.array(
      z
        .object({
          dataId: z.number().int(),
          denominator: z.number().int(),
          kind: z.number().int(),
        })
        .passthrough()
    ),
    exp: z.number().int(),
    traits: z.array(TraitSchema),
    gold: z.number().int(),
    name: z.string(),
    note: z.string(),
    params: z.array(z.number().int()).length(8),
  })
  .passthrough();

export const TroopPageSchema = z
  .object({
    conditions: z
      .object({
        actorHp: z.number().int(),
        actorId: z.number().int(),
        actorValid: z.boolean(),
        enemyHp: z.number().int(),
        enemyIndex: z.number().int(),
        enemyValid: z.boolean(),
        switchId: z.number().int(),
        switchValid: z.boolean(),
        turnA: z.number().int(),
        turnB: z.number().int(),
        turnEnding: z.boolean(),
        turnValid: z.boolean(),
      })
      .passthrough(),
    list: z.array(EventCommandSchema),
    span: z.number().int(),
  })
  .passthrough();

export const TroopSchema = z
  .object({
    id: z.number().int().min(1),
    members: z.array(
      z
        .object({
          enemyId: z.number().int(),
          x: z.number().int(),
          y: z.number().int(),
          hidden: z.boolean(),
        })
        .passthrough()
    ),
    name: z.string(),
    pages: z.array(TroopPageSchema),
  })
  .passthrough();

export const StateSchema = z
  .object({
    id: z.number().int().min(1),
    autoRemovalTiming: z.number().int(),
    chanceByDamage: z.number().int(),
    iconIndex: z.number().int(),
    maxTurns: z.number().int(),
    message1: z.string(),
    message2: z.string(),
    message3: z.string(),
    message4: z.string(),
    messageType: z.number().int().optional(),
    minTurns: z.number().int(),
    motion: z.number().int(),
    name: z.string(),
    note: z.string(),
    overlay: z.number().int(),
    priority: z.number().int(),
    releaseByDamage: z.boolean().optional(),
    removeAtBattleEnd: z.boolean(),
    removeByDamage: z.boolean(),
    removeByRestriction: z.boolean(),
    removeByWalking: z.boolean(),
    restriction: z.number().int(),
    stepsToRemove: z.number().int(),
    traits: z.array(TraitSchema),
  })
  .passthrough();

export const AnimationSchema = z
  .object({
    id: z.number().int().min(1),
    displayType: z.number().int(),
    effectName: z.string(),
    flashTimings: z.array(
      z
        .object({
          frame: z.number().int(),
          duration: z.number().int(),
          color: z.array(z.number().int()).length(4),
        })
        .passthrough()
    ),
    name: z.string(),
    offsetX: z.number().int(),
    offsetY: z.number().int(),
    rotation: z
      .object({
        x: z.number(),
        y: z.number(),
        z: z.number(),
      })
      .passthrough(),
    scale: z.number(),
    soundTimings: z.array(
      z
        .object({
          frame: z.number().int(),
          se: AudioFileSchema,
        })
        .passthrough()
    ),
    speed: z.number(),
  })
  .passthrough();

export const TilesetSchema = z
  .object({
    id: z.number().int().min(1),
    flags: z.array(z.number().int()),
    mode: z.number().int(),
    name: z.string(),
    note: z.string(),
    tilesetNames: z.array(z.string()).length(9),
  })
  .passthrough();

export const CommonEventSchema = z
  .object({
    id: z.number().int().min(1),
    list: z.array(EventCommandSchema),
    name: z.string(),
    switchId: z.number().int(),
    trigger: z.number().int(),
  })
  .passthrough();

export const DATABASE_SCHEMAS: Record<DatabaseType, z.ZodTypeAny> = {
  actors: ActorSchema,
  classes: ClassSchema,
  skills: SkillSchema,
  items: ItemSchema,
  weapons: WeaponSchema,
  armors: ArmorSchema,
  enemies: EnemySchema,
  troops: TroopSchema,
  states: StateSchema,
  animations: AnimationSchema,
  tilesets: TilesetSchema,
  common_events: CommonEventSchema,
};

function makeDefaultClassParams(): number[][] {
  const bases = [450, 80, 15, 15, 15, 15, 15, 15];
  const tops = [4500, 800, 150, 150, 150, 150, 150, 150];
  return bases.map((b, idx) => {
    const arr = new Array<number>(100).fill(0);
    arr[0] = 1;
    const t = tops[idx];
    for (let lv = 1; lv <= 99; lv++) {
      arr[lv] = Math.round(b + ((t - b) * (lv - 1)) / 98);
    }
    return arr;
  });
}

export function createDefaultTroopPage(): z.infer<typeof TroopPageSchema> {
  return {
    conditions: {
      actorHp: 50,
      actorId: 1,
      actorValid: false,
      enemyHp: 50,
      enemyIndex: 0,
      enemyValid: false,
      switchId: 1,
      switchValid: false,
      turnA: 0,
      turnB: 0,
      turnEnding: false,
      turnValid: false,
    },
    list: [{ code: 0, indent: 0, parameters: [] }],
    span: 0,
  };
}

export function createDefaultRecord(dbType: DatabaseType, id: number): Record<string, unknown> {
  switch (dbType) {
    case "actors":
      return {
        id,
        battlerName: "",
        characterIndex: 0,
        characterName: "",
        classId: 1,
        equips: [0, 0, 0, 0, 0],
        faceIndex: 0,
        faceName: "",
        traits: [],
        initialLevel: 1,
        maxLevel: 99,
        name: "",
        nickname: "",
        note: "",
        profile: "",
      };
    case "classes":
      return {
        id,
        expParams: [30, 20, 30, 30],
        traits: [],
        learnings: [],
        name: "",
        note: "",
        params: makeDefaultClassParams(),
      };
    case "skills":
      return {
        id,
        animationId: 0,
        damage: { critical: false, elementId: 0, formula: "0", type: 0, variance: 20 },
        description: "",
        effects: [],
        hitType: 0,
        iconIndex: 0,
        message1: "",
        message2: "",
        messageType: 1,
        mpCost: 0,
        name: "",
        note: "",
        occasion: 0,
        repeats: 1,
        requiredWtypeId1: 0,
        requiredWtypeId2: 0,
        scope: 1,
        speed: 0,
        stypeId: 1,
        successRate: 100,
        tpCost: 0,
        tpGain: 0,
      };
    case "items":
      return {
        id,
        animationId: 0,
        consumable: true,
        damage: { critical: false, elementId: 0, formula: "0", type: 0, variance: 20 },
        description: "",
        effects: [],
        hitType: 0,
        iconIndex: 0,
        itypeId: 1,
        name: "",
        note: "",
        occasion: 0,
        price: 0,
        repeats: 1,
        scope: 7,
        speed: 0,
        successRate: 100,
        tpGain: 0,
      };
    case "weapons":
      return {
        id,
        animationId: 0,
        description: "",
        etypeId: 1,
        traits: [
          { code: 31, dataId: 1, value: 0 },
          { code: 22, dataId: 0, value: 0 },
        ],
        iconIndex: 0,
        name: "",
        note: "",
        params: [0, 0, 0, 0, 0, 0, 0, 0],
        price: 0,
        wtypeId: 0,
      };
    case "armors":
      return {
        id,
        atypeId: 0,
        description: "",
        etypeId: 2,
        traits: [{ code: 22, dataId: 1, value: 0 }],
        iconIndex: 0,
        name: "",
        note: "",
        params: [0, 0, 0, 0, 0, 0, 0, 0],
        price: 0,
      };
    case "enemies":
      return {
        id,
        actions: [
          { conditionParam1: 0, conditionParam2: 0, conditionType: 0, rating: 5, skillId: 1 },
        ],
        battlerHue: 0,
        battlerName: "",
        dropItems: [
          { dataId: 1, denominator: 1, kind: 0 },
          { dataId: 1, denominator: 1, kind: 0 },
          { dataId: 1, denominator: 1, kind: 0 },
        ],
        exp: 0,
        traits: [
          { code: 22, dataId: 0, value: 0.95 },
          { code: 22, dataId: 1, value: 0.05 },
          { code: 31, dataId: 1, value: 0 },
        ],
        gold: 0,
        name: "",
        note: "",
        params: [100, 0, 10, 10, 10, 10, 10, 10],
      };
    case "troops":
      return {
        id,
        members: [],
        name: "",
        pages: [createDefaultTroopPage()],
      };
    case "states":
      return {
        id,
        autoRemovalTiming: 0,
        chanceByDamage: 100,
        iconIndex: 0,
        maxTurns: 1,
        message1: "",
        message2: "",
        message3: "",
        message4: "",
        messageType: 1,
        minTurns: 1,
        motion: 0,
        name: "",
        note: "",
        overlay: 0,
        priority: 50,
        releaseByDamage: false,
        removeAtBattleEnd: false,
        removeByDamage: false,
        removeByRestriction: false,
        removeByWalking: false,
        restriction: 0,
        stepsToRemove: 100,
        traits: [],
      };
    case "animations":
      return {
        id,
        displayType: 0,
        effectName: "",
        flashTimings: [],
        name: "",
        offsetX: 0,
        offsetY: 0,
        rotation: { x: 0, y: 0, z: 0 },
        scale: 100,
        soundTimings: [],
        speed: 100,
      };
    case "tilesets":
      return {
        id,
        flags: new Array<number>(8192).fill(0),
        mode: 1,
        name: "",
        note: "",
        tilesetNames: ["", "", "", "", "", "", "", "", ""],
      };
    case "common_events":
      return {
        id,
        list: [{ code: 0, indent: 0, parameters: [] }],
        name: "",
        switchId: 1,
        trigger: 0,
      };
  }
}
