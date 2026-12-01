import {
    GENERATED_NPC_ID_PREFIXES,
    GENERATED_NPC_NAMES,
    type Vector2,
} from '@my-game-ratata/contracts'

import { GameCharacter } from './character'
import { Mob1Controller } from './controllers'
import { effectiveMaxEnergy } from './effectiveResources'
import { initializeFatZombieConstellation } from './fatZombieConstellation'
import type { NavigationService } from './navigation'
import { mobSeed, type SpawnedCharacter } from './spawns'

export function createDungeonFatZombies(
    navigation: NavigationService,
    floor: number | undefined,
    worldSeed: string
): SpawnedCharacter[] {
    if (floor === undefined || floor < 2) {
        return []
    }
    return (navigation.grid.dungeonFatZombies ?? []).map((position, index) =>
        createDungeonFatZombie(
            navigation,
            position,
            floor,
            worldSeed,
            index + 1
        )
    )
}

export function createDungeonFatZombie(
    navigation: NavigationService,
    position: Vector2,
    floor: number,
    worldSeed: string,
    spawnNumber: number
): SpawnedCharacter {
    const locationId = navigation.grid.id
    if (navigation.isSolidTile(navigation.worldToTile(position))) {
        throw new Error(`Fat zombie inside a wall in ${locationId}`)
    }
    const id = `${GENERATED_NPC_ID_PREFIXES.fatZombie}_${locationId}_${String(spawnNumber)}`
    const character = new GameCharacter({
        id,
        nickname: GENERATED_NPC_NAMES.fatZombie[0],
        archetype: 'fat_zombie',
        controllerKind: 'mob1',
        faction: 'monsters',
        locationId,
        spawnPosition: position,
        mortal: true,
        respawnPolicy: 'none',
        revivable: false,
    })
    initializeFatZombieConstellation(character, worldSeed, floor)
    character.energy = effectiveMaxEnergy(character)
    return {
        character,
        controller: new Mob1Controller(mobSeed(id, 29_479), {
            fleeWhenThreatened: false,
        }),
    }
}
