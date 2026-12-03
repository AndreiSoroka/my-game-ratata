import type { Vector2, WorldObjectBounds } from '../contracts/src/index.ts'
import type { TileGrid } from '../contracts/src/mapTilePlacement.ts'
import type { DungeonCollapsePlacement } from './generate-dungeon-collapses.mjs'
import type { DungeonSpikesDefinition } from './generate-dungeon-features.mjs'

interface ChestSpawn {
    id: string
    position: Vector2
}

export function generateChestSpawns(
    grid: TileGrid,
    occupied: readonly WorldObjectBounds[],
    passages: readonly { trigger: WorldObjectBounds; arrival: Vector2 }[],
    hazardCells?: ReadonlySet<number>,
    dungeon?: boolean
): (ChestSpawn & { rich: boolean })[]

export function dungeonChestSpawns(
    id: string,
    map: unknown,
    features: {
        collapses: readonly DungeonCollapsePlacement[]
        spikes: ReadonlyMap<string, readonly DungeonSpikesDefinition[]>
    }
): readonly ChestSpawn[]
