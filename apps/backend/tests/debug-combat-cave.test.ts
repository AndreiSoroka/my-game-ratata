import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    DEBUG_COMBAT_CAVE_ID,
    doorApproachPoints,
} from '@my-game-ratata/contracts'
import { afterEach, expect, it, vi } from 'vitest'

import { handleAbilityCommand } from '../src/game/abilityCommands'
import { resolveCharacterDamage } from '../src/game/abilityDamage'
import { AdventureService } from '../src/game/adventure'
import { GameCharacter } from '../src/game/character'
import { resolveRespawnDelayMs } from '../src/game/characterDamage'
import { tickCharacterTimedState } from '../src/game/characterRecovery'
import { canAutoOpenDoors, findActorPath } from '../src/game/doorNavigation'
import type { DungeonPassage } from '../src/game/dungeonMapData'
import { NavigationService } from '../src/game/navigation'
import { advancePursuit } from '../src/game/pursuit'
import { pursuits } from '../src/game/pursuitState'
import { rememberPursuitPortal } from '../src/game/pursuitTravel'
import { GameRoom } from '../src/game/room'
import { openPathDoor } from '../src/game/worldDoors'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'
import { dungeonPassageTo } from '../src/game/worldPassages'
import { joinChestRoom } from './chestTestHelpers'

const now = 10_000
const caveId = DEBUG_COMBAT_CAVE_ID
const encounters = [
    { archetype: 'skeleton', number: 1, x: 120, doorX: 6 },
    { archetype: 'fat_zombie', number: 1, x: 280, doorX: 16 },
    { archetype: 'slime', number: 1, x: 440, doorX: 26 },
    { archetype: 'skeleton', number: 2, x: 600, doorX: 36 },
] as const

let activeRoom: GameRoom | undefined

afterEach(() => {
    activeRoom?.stop()
    activeRoom = undefined
    vi.unstubAllGlobals()
})

function fixture() {
    vi.stubGlobal('Bun', { env: {} })
    const maps = new WorldMaps({ profile: 'debug', seed: 'combat-cave' })
    const surface = maps.navigation(CENTER_LOCATION_ID)
    const room = new GameRoom(surface, {
        worldMaps: maps,
        worldClock: () => now,
    })
    activeRoom = room
    const monsters = encounters.map(({ archetype, number }) => {
        const monster = room.getCharacter(
            `mob_${archetype}_1_${caveId}_${String(number)}`
        )
        assert(monster !== undefined)
        return monster
    })
    const [skeleton, , , unarmedSkeleton] = monsters
    assert(skeleton !== undefined && unarmedSkeleton !== undefined)
    const navigation = room.navigationFor(skeleton)
    const exit = dungeonPassageTo(navigation, CENTER_LOCATION_ID)
    const entrance = dungeonPassageTo(surface, caveId)
    assert(entrance !== undefined && exit !== undefined)
    return {
        maps,
        room,
        navigation,
        surface,
        entrance,
        exit,
        monsters,
        skeleton,
        unarmedSkeleton,
    }
}

it('registers the four authored combatants with the ordinary combat rules', () => {
    const { room, navigation, monsters, skeleton, unarmedSkeleton } = fixture()
    expect(
        room
            .snapshot(now, caveId)
            .characters.map(({ id }) => id)
            .sort()
    ).toEqual(monsters.map(({ id }) => id).sort())
    for (const [index, { x, archetype }] of encounters.entries()) {
        const monster = monsters[index]
        assert(monster !== undefined)
        const position = { x, y: 296 }
        expect(monster).toMatchObject({
            archetype,
            faction: 'monsters',
            locationId: caveId,
            spawnLocationId: caveId,
            position,
            spawnPosition: position,
        })
        expect(navigation.isSolidTile(navigation.worldToTile(position))).toBe(
            false
        )
    }
    expect(skeleton.equipment.weapon?.itemId).toBe('old_sword')
    expect(unarmedSkeleton.equipment.weapon).toBeUndefined()
    expect(
        handleAbilityCommand(
            unarmedSkeleton,
            { type: 'use_ability', abilityId: 'skeleton_strike' },
            room.abilityContextFor(unarmedSkeleton, now)
        )
    ).toMatchObject([
        {
            kind: 'attack',
            actorId: unarmedSkeleton.id,
            abilityId: 'skeleton_strike',
        },
    ])
})

it('respawns both regular skeletons in their own rooms at the standard deadline', () => {
    const { room, skeleton, unarmedSkeleton } = fixture()
    const { actor } = joinChestRoom(room, 'Combat cave tester')
    actor.locationId = caveId
    for (const target of [skeleton, unarmedSkeleton]) {
        const delay = resolveRespawnDelayMs(target)
        resolveCharacterDamage({
            actor,
            target,
            amount: target.maxHp * 10,
            damageKind: 'physical',
            respawnDelayMs: delay,
            now,
            random: () => 0.5,
        })
        expect(target.respawnAt).toBe(now + delay)
        tickCharacterTimedState(target, now + delay - 1)
        expect(target.alive).toBe(false)
        tickCharacterTimedState(target, now + delay)
        expect(target.alive).toBe(true)
        expect(target.locationId).toBe(caveId)
        expect(target.position).toEqual(target.spawnPosition)
    }
    expect(skeleton.equipment.weapon?.itemId).toBe('old_sword')
    expect(unarmedSkeleton.equipment.weapon).toBeUndefined()
})

it('opens each combat room independently for players while disabling automatic door opening for its occupants', () => {
    const { maps, navigation, exit, monsters } = fixture()
    const adventure = new AdventureService(maps.adventureData())
    const doors = navigation.grid.doors ?? []
    expect(doors.map(({ id }) => id)).toEqual(
        encounters.map(
            ({ doorX }) => `${caveId}:door:corridor-${String(doorX)}-12`
        )
    )

    for (const [index, door] of doors.entries()) {
        const monster = monsters[index]
        assert(monster !== undefined)
        const { bounds, id } = door
        const approaches = doorApproachPoints(bounds, 'closed')
        const outside = approaches.find(
            (point) => navigation.findPathWorld(exit.arrival, point).length > 0
        )
        const inside = approaches.find((point) => point !== outside)
        assert(outside !== undefined && inside !== undefined)

        expect(canAutoOpenDoors(monster)).toBe(false)
        expect(findActorPath(navigation, monster, outside)).toEqual([])
        const spawnPosition = monster.position
        monster.position = inside
        const threshold = {
            x: bounds.x + bounds.width / 2,
            y: bounds.y + bounds.height / 2,
        }
        expect(
            openPathDoor(monster, navigation, threshold, now)
        ).toBeUndefined()
        expect(navigation.door(id)?.state).toBe('closed')
        monster.position = spawnPosition

        const player = new GameCharacter({
            id: 'cave-explorer',
            nickname: 'Cave Explorer',
            archetype: 'human',
            controllerKind: 'network_player',
            locationId: caveId,
            spawnPosition: navigation.tileToWorld(
                navigation.worldToTile(outside)
            ),
        })
        expect(
            adventure.handleResult(
                player,
                { type: 'world_interact', objectId: id, doorAction: 'open' },
                monsters,
                navigation,
                now
            )
        ).toMatchObject({
            accepted: true,
            events: [
                { kind: 'door_interact', actorId: player.id, objectId: id },
            ],
        })
        for (const other of monsters) {
            const path = navigation.findPathWorld(
                exit.arrival,
                other.spawnPosition
            )
            expect(path.at(-1)).toEqual(
                other === monster ? monster.spawnPosition : undefined
            )
        }
        expect(
            adventure.handleResult(
                player,
                { type: 'world_interact', objectId: id, doorAction: 'close' },
                monsters,
                navigation,
                now
            ).accepted
        ).toBe(true)
        expect(navigation.door(id)?.state).toBe('closed')
    }
})

it('keeps combatants in the cave when players use stairs or a city portal', () => {
    const {
        maps,
        room,
        navigation,
        surface,
        entrance,
        exit,
        monsters,
        skeleton,
    } = fixture()
    const surfaceWithPortal = new NavigationService({
        ...surface.grid,
        cityAnchors: {
            ...surface.grid.cityAnchors,
            'portal.1': entrance.arrival,
        },
    })
    const world = new WorldLocations(surfaceWithPortal, undefined, maps)
    const { actor: player } = joinChestRoom(room, 'Cave traveller')

    expect(cross(world, player, entrance)).toBeDefined()
    expect(player.locationId).toBe(caveId)
    expect(player.position).toEqual(exit.arrival)
    for (const monster of monsters) {
        expect(cross(world, monster, exit)).toBeUndefined()
        expect(monster.locationId).toBe(caveId)
    }
    expect(cross(world, player, exit)).toBeDefined()
    expect(player.locationId).toBe(CENTER_LOCATION_ID)
    expect(player.position).toEqual(entrance.arrival)

    expect(cross(world, player, entrance)).toBeDefined()
    skeleton.position = skeleton.spawnPosition
    const neighbor = navigation.walkableNeighbors(
        navigation.worldToTile(skeleton.position)
    )[0]
    assert(neighbor !== undefined)
    player.position = navigation.tileToWorld(neighbor)
    expect(advancePursuit(skeleton, player, room, now).target).toBe(player)
    const portal = world.portals.open(player, now)
    assert(portal !== undefined)
    expect(
        world.usePortal(player, portal.source.id, now, (passage) => {
            rememberPursuitPortal(player, passage, monsters, navigation, now)
        })
    ).toBeDefined()
    expect(player.locationId).toBe(CENTER_LOCATION_ID)
    expect(pursuits.get(skeleton)?.crossing).toMatchObject({
        endpointId: portal.source.id,
    })
    skeleton.position = portal.source.position
    expect(
        world.usePortal(skeleton, portal.source.id, now, vi.fn())
    ).toBeUndefined()
    expect(skeleton.locationId).toBe(caveId)
    expect(
        world.usePortal(player, portal.destination.id, now, vi.fn())
    ).toBeDefined()
    expect(player.locationId).toBe(caveId)
})

function cross(
    world: WorldLocations,
    actor: GameCharacter,
    passage: DungeonPassage
) {
    actor.position = { ...passage.position }
    return world.travel(
        actor,
        {
            x: passage.position.x - passage.arrival.x,
            y: passage.position.y - passage.arrival.y,
        },
        now,
        passage.arrival
    )
}
