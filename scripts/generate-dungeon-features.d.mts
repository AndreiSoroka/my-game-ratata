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

export function generateDungeonFloorFeatures(
    floors: readonly { id: string; map: unknown }[],
    seed: string | number,
    fixed?: boolean
): {
    collapses: DungeonCollapsePlacement[]
    spikes: ReadonlyMap<string, readonly DungeonSpikesDefinition[]>
}
