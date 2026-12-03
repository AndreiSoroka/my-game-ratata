import type { WorldMapLabel } from '../contracts/src/worldMapLabels.ts'

export interface DungeonDefinition {
    id: string
    name: string
    size: 'small' | 'medium' | 'large'
    surfaceLocationId: string
    dangerLevel: number
    towerVariant: number
    floorCount: number
    useMaximumRooms?: true
}

export interface DungeonFloorDefinition extends DungeonDefinition {
    dungeonId: string
    floor: number
    floorSize: DungeonDefinition['size']
}

export type DungeonEncounterProfile = 'skeletons' | 'traps' | 'mixed'

export interface DungeonProfileBudgets {
    readonly skeletons: number
    readonly spikes: number
    readonly collapses: number
}

interface DungeonTilePoint {
    x: number
    y: number
}

interface DungeonRoomBounds extends DungeonTilePoint {
    width: number
    height: number
}

type DungeonSpawnType = 'skeleton' | 'fat_zombie' | 'slime' | 'unarmed_skeleton'

interface FixedDungeonLayout {
    width: number
    height: number
    rooms: readonly (DungeonRoomBounds & {
        centerX: number
        centerY: number
        noSpawns?: boolean
    })[]
    corridors?: readonly DungeonRoomBounds[]
    doors?: readonly (DungeonTilePoint & {
        kind: 'corridor' | 'chamber'
        nameKey?: `authored.map.${WorldMapLabel}`
    })[]
    spawns?: readonly (DungeonTilePoint & { type: DungeonSpawnType })[]
    secret?: {
        entry: DungeonTilePoint
        rooms: readonly DungeonRoomBounds[]
        pillars?: readonly DungeonTilePoint[]
        reward?: {
            chest: DungeonTilePoint
            guards: readonly DungeonTilePoint[]
        }
    }
}

export const towerTileset: { firstgid: number; source: string }
export const maximumDungeonFloorCount: number

export function minimumDungeonFloorCount(
    size: DungeonDefinition['size']
): number

export function dungeonTowerGroundCell(column: number, row: number): boolean

export function seededRoll(seed: string | number): (limit: number) => number

export function dungeonEncounterProfile(
    seed: string | number,
    dungeonId: string,
    floorNumber: number
): DungeonEncounterProfile

export function dungeonProfileBudgets(
    profile: DungeonEncounterProfile,
    size: DungeonDefinition['size']
): DungeonProfileBudgets

export function readDungeonProfile(map: {
    properties?: readonly { name: string; value: unknown }[]
}): DungeonEncounterProfile | undefined

export function readDungeonFloorSize(map: {
    properties?: readonly { name: string; value: unknown }[]
}): DungeonDefinition['size'] | undefined

export function createDungeonTowerPassage(
    definition: DungeonDefinition,
    x: number,
    y: number,
    id: number
): {
    id: number
    name: string
    type: string
    x: number
    y: number
    properties: { name: string; type: string; value: unknown }[]
}

export function generateDungeonRegion(
    seed: string | number,
    surfaceLocations: readonly { id: string; dangerLevel: number }[]
): DungeonDefinition[]

export function generateDungeonFloors(
    dungeon: DungeonDefinition,
    options?: { seed: string | number }
): DungeonFloorDefinition[]

export function generateDungeonMap(
    definition: DungeonDefinition | DungeonFloorDefinition,
    seed: string | number,
    regionName: string,
    fixedLayout?: FixedDungeonLayout
): unknown
