import type {
    createDungeonTowerPassage,
    DungeonDefinition,
    DungeonFloorDefinition,
} from './generate-dungeons.mjs'
import type { DebugDungeonCollapseFixture } from './generate-dungeon-collapses.mjs'

export const debugDungeonCollapses: Readonly<
    Record<string, DebugDungeonCollapseFixture>
>
export const debugDungeonSpike: Readonly<{
    locationId: string
    tileX: number
    tileY: number
}>

export function debugDungeonDefinitions(
    surfaceLocationId: string
): DungeonDefinition[]

export function debugDungeonEntrance(
    definition: DungeonDefinition,
    x: number,
    y: number,
    index: number
): ReturnType<typeof createDungeonTowerPassage>

export function generateDebugDungeonMap(
    definition: DungeonFloorDefinition,
    lootSeed: string | number,
    regionName: string
): unknown
