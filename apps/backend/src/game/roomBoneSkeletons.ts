import { containerBounds } from '@my-game-ratata/contracts'

import {
    boneSkeletonSpawnBounds,
    findBoneSkeletonSpawnTiles,
} from './boneSkeletonSpawns'
import {
    type CharacterRegistrationEnvironment,
    registerRoomCharacter,
} from './roomCharacterRegistration'
import { createSkeleton } from './spawns'
import type { WorldLocations } from './worldLocations'

export function bindBoneSkeletonSpawns(
    world: WorldLocations,
    environment: CharacterRegistrationEnvironment & {
        now: () => number
        onRegistered: () => void
    }
): void {
    for (const [locationId, { inventory, navigation }] of world.locations) {
        inventory.raiseBoneSkeletons = (anchor, swords) => {
            const now = environment.now()
            const occupants = [
                ...inventory
                    .snapshotChests(now)
                    .map(
                        ({ bounds, position }) =>
                            bounds ?? containerBounds(position)
                    ),
                ...[...environment.characters.values()]
                    .filter(
                        (actor) =>
                            actor.alive && actor.locationId === locationId
                    )
                    .map((actor) => boneSkeletonSpawnBounds(actor.position)),
            ]
            const tiles = findBoneSkeletonSpawnTiles(
                navigation,
                anchor.position,
                occupants
            )
            if (tiles === undefined) {
                return false
            }

            const pair = tiles.map((tile, index) =>
                createSkeleton(
                    navigation,
                    `_bones_${anchor.id}_${String(index + 1)}`,
                    tile,
                    'none',
                    true,
                    false,
                    swords[index] ?? null
                )
            )
            if (
                pair.some(({ character }) =>
                    environment.characters.has(character.id)
                )
            ) {
                return false
            }
            for (const entry of pair) {
                entry.character.lifeStartedAt = now
                entry.character.animationStartedAt = now
                registerRoomCharacter(entry, environment, locationId)
            }
            environment.onRegistered()
            return true
        }
    }
}
