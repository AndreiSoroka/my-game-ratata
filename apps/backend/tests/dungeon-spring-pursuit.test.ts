import assert from 'node:assert/strict'

import { CENTER_LOCATION_ID, PURSUIT_RULES } from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import type { DungeonPassage } from '../src/game/dungeonMapData'
import { advanceCharacter } from '../src/game/movement'
import { NavigationService } from '../src/game/navigation'
import { advancePursuit } from '../src/game/pursuit'
import { pursuits } from '../src/game/pursuitState'
import type { GameRoom } from '../src/game/room'
import {
    characterMovementIntent,
    stairMovementSteps,
    travelRoomCharacter,
} from '../src/game/roomTravel'
import { WorldLocations } from '../src/game/worldLocations'
import { createLocationState } from '../src/game/worldLocationState'

it.each([
    { homeFloor: 1, direction: 'down', step: 1 },
    { homeFloor: 4, direction: 'up', step: -1 },
] as const)(
    'follows visible stairs $direction for two floors and walks back to its spring',
    ({ homeFloor, direction, step }) => {
        const f = fixture(homeFloor)
        expect(f.decide().target).toBe(f.target)
        for (let distance = 1; distance <= 2; distance += 1) {
            // Observe the actual stair used, including the second descent of a hall.
            const alternate = homeFloor === 1 && distance === 1
            const stair = f.stair(f.target, direction, alternate)
            f.walk(f.target, stair)
            expect(f.target.locationId).toBe(
                floorId(homeFloor + distance * step)
            )
            const landing = f.stair(
                f.target,
                direction === 'up' ? 'down' : 'up',
                alternate
            ).arrival
            expect(f.target.position).toEqual(landing)
            expect(pursuits.get(f.slime)?.crossing).toMatchObject({
                passageId: stair.id,
                to: f.target.locationId,
            })
            f.runUntil(() => f.slime.locationId === f.target.locationId)
            expect(f.slime.locationId).toBe(f.target.locationId)
            expect(f.slime.position).toEqual(landing)
            expect(pursuits.get(f.slime)?.crossing).toBeUndefined()
            expect(f.decide().target).toBe(f.target)
        }

        f.walk(f.target, f.stair(f.target, direction))
        expect(f.target.locationId).toBe(floorId(homeFloor + 3 * step))
        expect(pursuits.get(f.slime)?.phase).toBe('return')
        f.runUntil(() => !pursuits.has(f.slime))
        expect(f.slime.locationId).toBe(f.slime.spawnLocationId)
        expect(f.pursuerFloors.has(f.target.locationId)).toBe(false)
        expect(pursuits.has(f.slime)).toBe(false)
    }
)

it('rejects unobserved, different or expired stairs even when the target floor is allowed', () => {
    const f = fixture(1)
    const regular = f.stair(f.target, 'down')
    const alternate = f.stair(f.target, 'down', true)
    f.walk(f.slime, alternate)
    expect(f.slime.locationId).toBe(floorId(1))
    f.walkTo(f.slime, alternate.arrival)
    expect(f.decide().target).toBe(f.target)
    f.walk(f.target, alternate)
    expect(pursuits.get(f.slime)?.crossing).toMatchObject({
        passageId: alternate.id,
    })
    f.walk(f.slime, regular)
    expect(f.slime.locationId).toBe(floorId(1))
    f.elapse(PURSUIT_RULES.observedExitMs)
    f.walk(f.slime, alternate)
    expect(f.slime.locationId).toBe(floorId(1))
})

it('keeps slimes underground and out of a third floor when forced into a cave-in', () => {
    const f = fixture(1)
    const portal = f.world.portals.open(f.target, 1_000)
    assert(portal !== undefined)
    expect(f.world.portals.reachable(f.slime, portal)).toBe(true)
    expect(
        f.world.usePortal(f.slime, portal.source.id, 1_000, () => undefined)
    ).toBeUndefined()
    expect(f.decide().target).toBe(f.target)
    f.walk(f.target, f.stair(f.target, 'up'))
    expect(f.target.locationId).toBe(CENTER_LOCATION_ID)
    expect(pursuits.get(f.slime)?.phase).toBe('return')
    f.walk(f.slime, f.stair(f.slime, 'up'))
    expect(f.slime.locationId).toBe(floorId(1))

    expect(
        f.caveIn(floorId(3)).some(({ kind }) => kind === 'dungeon_fall')
    ).toBe(true)
    expect(f.slime.locationId).toBe(floorId(3))
    const hp = f.slime.hp
    const { navigation } = f.world.get(f.slime.locationId)
    const hole = navigation.worldToTile(f.slime.position)
    const nearbyHole = { x: hole.x + 1, y: hole.y }
    navigation.grid.openDungeonHoles = new Set([
        hole.y * navigation.grid.width + hole.x,
        nearbyHole.y * navigation.grid.width + nearbyHole.x,
    ])
    expect(
        f.caveIn(floorId(4)).some(({ kind }) => kind === 'dungeon_fall')
    ).toBe(true)
    expect(f.slime.locationId).toBe(floorId(3))
    expect(f.slime.hp).toBeLessThan(hp)
    const ledge = navigation.worldToTile(f.slime.position)
    expect(ledge).not.toEqual(hole)
    expect(ledge).not.toEqual(nearbyHole)
})

function fixtureWorld() {
    const surface = fixtureNavigation('fixture-surface', [
        passage(CENTER_LOCATION_ID, 0, 'down'),
    ])
    const world = new WorldLocations(surface)
    for (let floor = 1; floor <= 4; floor += 1) {
        const id = floorId(floor)
        const navigation = fixtureNavigation(id, [
            passage(id, floor, 'up'),
            ...(floor === 4 ? [] : [passage(id, floor, 'down')]),
            ...(floor === 1 ? [passage(id, floor, 'down', true)] : []),
            ...(floor === 2 ? [passage(id, floor, 'up', true)] : []),
        ])
        const location = createLocationState(
            { ...world.get().description, id, biome: 'dungeon' },
            navigation,
            undefined,
            undefined
        )
        location.description.dungeonId = 'cave'
        location.description.floor = floor
        location.description.surfaceLocationId = CENTER_LOCATION_ID
        world.locations.set(id, location)
    }
    return world
}

function fixture(homeFloor: number) {
    const world = fixtureWorld()
    const locationId = floorId(homeFloor)
    const slime = new GameCharacter({
        id: 'slime',
        nickname: 'Slime',
        archetype: 'slime',
        controllerKind: 'mob1',
        faction: 'monsters',
        locationId,
        spawnPosition: { x: 65, y: 64 },
        dungeonSpringHome: {
            sourceId: 'spring',
            dungeonId: 'cave',
            floor: homeFloor,
        },
    })
    const target = new GameCharacter({
        id: 'target',
        nickname: 'Player',
        archetype: 'human',
        controllerKind: 'network_player',
        locationId,
        spawnPosition: { x: 76, y: 64 },
    })
    const characters = new Map([
        [slime.id, slime],
        [target.id, target],
    ])
    const navigationFor = (actor: GameCharacter) =>
        world.get(actor.locationId).navigation
    const room = {
        getCharacter: (id: string) => characters.get(id),
        navigationFor,
        nextLocationToward: world.nextLocationToward,
        findVisibleTarget: () => undefined,
    } as unknown as GameRoom
    let now = 1_000
    const pursuerFloors = new Set([slime.locationId])
    const decide = () => advancePursuit(slime, target, room, now)
    const move = (actor: GameCharacter) => {
        now += 50
        const navigation = navigationFor(actor)
        const intent = characterMovementIntent(actor, now, 50)
        const travelSteps = stairMovementSteps(navigation)
        advanceCharacter({
            character: actor,
            navigation,
            now,
            deltaMs: 50,
            travelSteps,
        })
        travelRoomCharacter(actor, intent, world, characters, now, travelSteps)
        pursuerFloors.add(slime.locationId)
    }
    const walkTo = (actor: GameCharacter, point: { x: number; y: number }) => {
        actor.setPath(navigationFor(actor).findPathWorld(actor.position, point))
        for (let tick = 0; tick < 160 && actor.hasPath(); tick += 1) {
            move(actor)
        }
        expect(actor.hasPath()).toBe(false)
    }
    return {
        world,
        slime,
        target,
        decide,
        pursuerFloors,
        walkTo,
        stair: (
            actor: GameCharacter,
            direction: 'up' | 'down',
            alternate = false
        ) => {
            const found = navigationFor(actor).grid.dungeonPassages?.find(
                (entry) =>
                    entry.direction === direction &&
                    (entry.alternate === true) === alternate
            )
            assert(found !== undefined)
            return found
        },
        walk: (actor: GameCharacter, stair: DungeonPassage) =>
            walkTo(actor, stair.position),
        elapse: (milliseconds: number) => {
            now += milliseconds
        },
        runUntil: (done: () => boolean) => {
            for (let tick = 0; tick < 240 && !done(); tick += 1) {
                decide()
                move(slime)
            }
        },
        caveIn: (destinationLocationId: string) =>
            world.fallThrough(
                slime,
                {
                    id: 'fall',
                    locationId: slime.locationId,
                    cell: 0,
                    position: slime.position,
                    destinationLocationId,
                    destination: { x: 56, y: 56 },
                    minimumWeightKg: 20,
                    surfaceGid: 2096,
                    holeGid: 2097,
                },
                12,
                now
            ),
    }
}

function fixtureNavigation(id: string, dungeonPassages: DungeonPassage[]) {
    return new NavigationService({
        id,
        width: 10,
        height: 8,
        tileWidth: 16,
        tileHeight: 16,
        solidLayerNames: [],
        solid: Array<boolean>(80).fill(false),
        dungeonPassages,
    })
}

function floorId(floor: number) {
    return floor === 0 ? CENTER_LOCATION_ID : `cave-${String(floor)}`
}

function passage(
    id: string,
    floor: number,
    direction: 'up' | 'down',
    alternate = false
): DungeonPassage {
    const up = direction === 'up'
    const neighbor = floorId(floor + (up ? -1 : 1))
    const position = alternate ? { x: 72, y: 104 } : { x: up ? 24 : 120, y: 56 }
    const prefix = alternate ? 'alternate-' : ''
    return {
        id: `${id}:${prefix}${direction}`,
        direction,
        destinationLocationId: neighbor,
        destinationPassageId: `${neighbor}:${prefix}${up ? 'down' : 'up'}`,
        position,
        arrival: alternate ? { x: 72, y: 88 } : { x: up ? 40 : 104, y: 56 },
        triggerBounds: {
            x: position.x - 8,
            y: position.y - 8,
            width: 16,
            height: 16,
        },
        ...(alternate ? { alternate: true } : {}),
    }
}
