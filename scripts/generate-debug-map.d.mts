import type { DungeonDefinition } from './generate-dungeons.mjs'
import type { GeneratedLocationDefinition } from './generate-map.mjs'

export function generateDebugSurface(
    definition: GeneratedLocationDefinition,
    dungeons: readonly DungeonDefinition[],
    regionName: string
): unknown
