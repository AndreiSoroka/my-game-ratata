import type { Vector2, WorldObjectBounds } from '../contracts/src/index.ts'
import type { DungeonCollapsePlacement } from './generate-dungeon-collapses.mjs'

export interface DungeonSpikesDefinition {
    id: string
    locationId: string
    index: number
    position: Vector2
    bounds: WorldObjectBounds
    surfaceGid: number
}

export interface DungeonFloorPointReport {
    readonly mobPoints: number
    readonly spentMobPoints: number
    readonly unusedMobPoints: number
    readonly trapPoints: number
    readonly spentTrapPoints: number
    readonly unusedTrapPoints: number
    readonly targetTraps: number
    readonly placedTraps: number
    readonly bonusPoints: number
    readonly trapYieldPercent: number
}

export function generateDungeonFloorFeatures(
    floors: readonly { id: string; map: unknown }[],
    seed: string | number,
    fixed?: boolean
): {
    collapses: DungeonCollapsePlacement[]
    spikes: ReadonlyMap<string, readonly DungeonSpikesDefinition[]>
    pointReports: ReadonlyMap<string, DungeonFloorPointReport>
}
