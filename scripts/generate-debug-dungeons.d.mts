import type {
    createDungeonTowerPassage,
    DungeonDefinition,
    DungeonFloorDefinition,
} from './generate-dungeons.mjs'

export function debugDungeonDefinitions(
    surfaceLocationId: string
): DungeonDefinition[]

export function debugDungeonEntrance(
    definition: DungeonDefinition,
    x: number,
    y: number
): ReturnType<typeof createDungeonTowerPassage>

export function generateDebugDungeonMap(
    definition: DungeonFloorDefinition,
    lootSeed: string | number,
    regionName: string
): unknown
