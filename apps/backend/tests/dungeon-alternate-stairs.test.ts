import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
} from '@my-game-ratata/contracts'
import { expect, it, vi } from 'vitest'

import { dungeonPassageDraftLevel } from '../src/game/dungeonDraft'
import { validateDungeonLinks } from '../src/game/dungeonLinks'
import {
    type DungeonPassage,
    readDungeonMapData,
} from '../src/game/dungeonMapData'
import { createItemInstance } from '../src/game/inventory'
import { readTiledMap } from '../src/game/navigationGrid'
import { GameRoom } from '../src/game/room'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'
import {
    dungeonPassageDestination,
    dungeonPassageTo,
} from '../src/game/worldPassages'
import { joinChestRoom } from './chestTestHelpers'

const upper = 'dungeon-large'

function alternateStairs() {
    const maps = new WorldMaps({ seed: 'dungeon-halls-193' })
    const world = new WorldLocations(
        maps.navigation(CENTER_LOCATION_ID),
        undefined,
        maps
    )
    const { navigation: source } = world.get(upper)
    const passages = source.grid.dungeonPassages
    assert(passages !== undefined)
    const regular = passages.find(
        ({ direction, alternate }) => direction === 'down' && alternate !== true
    )
    const alternate = passages.find(({ alternate }) => alternate === true)
    assert(regular !== undefined && alternate !== undefined)
    const lower = regular.destinationLocationId
    const { navigation: destination } = world.get(lower)
    const up = destination.grid.dungeonPassages?.find(
        ({ direction, alternate }) => direction === 'up' && alternate !== true
    )
    const alternateUp = destination.grid.dungeonPassages?.find(
        ({ direction, alternate }) => direction === 'up' && alternate === true
    )
    assert(up !== undefined && alternateUp !== undefined)
    return {
        maps,
        world,
        source,
        destination,
        lower,
        alternate,
        regular,
        up,
        alternateUp,
    }
}

it('walks both reciprocal stairs with separate landings and no fall or loop', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    vi.stubGlobal('Bun', { env: {} })
    const { maps, source, lower, alternate, regular, up, alternateUp } =
        alternateStairs()
    const room = new GameRoom(maps.navigation(CENTER_LOCATION_ID), {
        worldMaps: maps,
    })
    try {
        source.grid.dungeonPassages = [
            alternate,
            ...(source.grid.dungeonPassages ?? []).filter(
                (entry) => entry !== alternate
            ),
        ]
        expect(dungeonPassageTo(source, lower)).toBe(regular)
        expect(alternateUp.arrival).not.toEqual(up.arrival)

        room.start()
        for (const [down, ascent, nickname] of [
            [alternate, alternateUp, 'Alternate walker'],
            [regular, up, 'Regular walker'],
        ] as const) {
            const player = joinChestRoom(room, nickname)
            const { actor, sent } = player
            actor.locationId = upper
            actor.position = { ...down.arrival }
            actor.inventory.push(createItemInstance('food'))
            const { hp, id } = actor
            const inventory = [...actor.inventory]
            expect(
                room.snapshot(room.gameplayNow(), upper, id).dungeonDraftLevel
            ).toBeGreaterThan(0.5)
            walkToStair(room, player, down)
            expect(actor).toMatchObject({
                id,
                hp,
                locationId: lower,
                position: ascent.arrival,
                inventory,
            })
            expect(
                room.snapshot(room.gameplayNow(), lower, id).dungeonDraftLevel
            ).toBeGreaterThan(0.5)
            vi.advanceTimersByTime(100)
            expect(actor.locationId).toBe(lower)
            walkToStair(room, player, ascent)
            expect(actor).toMatchObject({
                id,
                hp,
                locationId: upper,
                position: down.arrival,
                inventory,
            })
            expect(
                sent.some(
                    (message) =>
                        message.type === 'event' &&
                        message.event.kind === 'dungeon_fall'
                )
            ).toBe(false)
        }
    } finally {
        room.stop()
        vi.useRealTimers()
        vi.unstubAllGlobals()
    }
})

function walkToStair(
    room: GameRoom,
    { actor, socket }: ReturnType<typeof joinChestRoom>,
    stair: DungeonPassage
): void {
    const from = actor.locationId
    room.handleMessage(
        socket,
        JSON.stringify({ type: 'move_to', target: stair.position })
    )
    for (let tick = 0; tick < 10 && actor.locationId === from; tick++) {
        vi.advanceTimersByTime(50)
    }
}

it('lets the draft spread along an open staircase edge and blocks it from the side corridor', () => {
    const maps = new WorldMaps({ profile: 'debug', seed: 'ratata-debug' })
    const open = maps.navigation('dungeon-debug-deep').grid
    const behindWall = maps.navigation('dungeon-debug-deepest-floor-2').grid
    const surfaceExit = maps.navigation('dungeon-debug-shallow').grid

    expect(
        dungeonPassageDraftLevel(open, { x: 148, y: 335.5 })
    ).toBeGreaterThan(0.3)
    expect(dungeonPassageDraftLevel(open, { x: 192, y: 328 })).toBeCloseTo(1)
    expect(
        dungeonPassageDraftLevel(behindWall, { x: 80, y: 184 })
    ).toBeGreaterThan(0)
    expect(dungeonPassageDraftLevel(behindWall, { x: 120, y: 216 })).toBe(0)
    expect(
        dungeonPassageDraftLevel(surfaceExit, { x: 148, y: 224.5 })
    ).toBeGreaterThan(0.3)
})

it('requires the compact ascent to point back to its exact compact descent', () => {
    const { world, destination, alternate, alternateUp, regular, up } =
        alternateStairs()
    expect(dungeonPassageDestination(alternate, upper, destination)).toBe(
        alternateUp
    )
    expect(dungeonPassageDestination(regular, upper, destination)).toBe(up)
    destination.grid.dungeonPassages =
        destination.grid.dungeonPassages?.map((entry) =>
            entry === alternateUp
                ? { ...entry, destinationPassageId: regular.id }
                : entry
        ) ?? []
    expect(
        dungeonPassageDestination(alternate, upper, destination)
    ).toBeUndefined()
    expect(() => validateDungeonLinks(world.locations)).toThrow(
        'Invalid dungeon link'
    )
})

it('walks a generated shortcut two floors down and returns to its own landing', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    vi.stubGlobal('Bun', { env: {} })
    const maps = new WorldMaps({ profile: 'debug', seed: 'ratata-debug' })
    const room = new GameRoom(maps.navigation(CENTER_LOCATION_ID), {
        worldMaps: maps,
    })
    try {
        const from = `${DEBUG_PROCEDURAL_CAVE_ID}-floor-2`
        const middle = `${DEBUG_PROCEDURAL_CAVE_ID}-floor-3`
        const to = `${DEBUG_PROCEDURAL_CAVE_ID}-floor-4`
        const world = new WorldLocations(
            maps.navigation(CENTER_LOCATION_ID),
            undefined,
            maps
        )
        const { navigation: source } = world.get(from)
        const { navigation: destination } = world.get(to)
        const descents = source.grid.dungeonPassages?.filter(
            ({ direction }) => direction === 'down'
        )
        expect(descents).toHaveLength(3)
        const down = descents?.find(({ skipsFloor }) => skipsFloor)
        const up = destination.grid.dungeonPassages?.find(
            ({ skipsFloor }) => skipsFloor
        )
        assert(down !== undefined && up !== undefined)
        expect(dungeonPassageDestination(down, from, destination)).toBe(up)
        expect(dungeonPassageDestination(up, to, source)).toBe(down)
        expect(world.nextLocationToward(from, to)).toBe(middle)
        expect(dungeonPassageTo(source, middle)?.alternate).toBeUndefined()
        expect(dungeonPassageTo(source, to)).toBeUndefined()

        room.start()
        const player = joinChestRoom(room, 'Shortcut explorer')
        const { actor, sent } = player
        actor.locationId = from
        actor.position = { ...down.arrival }
        const hp = actor.hp
        walkToStair(room, player, down)
        expect(actor).toMatchObject({
            locationId: to,
            position: up.arrival,
            hp,
        })
        vi.advanceTimersByTime(100)
        expect(actor.locationId).toBe(to)
        walkToStair(room, player, up)
        expect(actor).toMatchObject({
            locationId: from,
            position: down.arrival,
            hp,
        })
        expect(
            sent.some(
                (message) =>
                    message.type === 'event' &&
                    message.event.kind === 'dungeon_fall'
            )
        ).toBe(false)

        const counterparts = destination.grid.dungeonPassages
        assert(counterparts !== undefined)
        const untagged = { ...up }
        delete untagged.skipsFloor
        destination.grid.dungeonPassages = counterparts.map((entry) =>
            entry === up ? untagged : entry
        )
        expect(
            dungeonPassageDestination(down, from, destination)
        ).toBeUndefined()
        expect(() => validateDungeonLinks(world.locations)).toThrow(
            'Invalid dungeon link'
        )
    } finally {
        room.stop()
        vi.useRealTimers()
        vi.unstubAllGlobals()
    }
})

it('rejects wrong floors, shared landings, multiple alternates per direction and alternate surface exits', () => {
    const { maps, regular: main } = alternateStairs()
    const asset = maps.asset(maps.epoch, upper)
    assert(asset !== undefined)
    const map = readTiledMap(JSON.parse(asset.body))
    const raw = map.layers.find(
        ({ name }) => name === 'Dungeon passages'
    )?.objects
    const extra = raw?.find(
        ({ properties }) =>
            properties?.some(({ name }) => name === 'alternate') === true
    )
    assert(raw !== undefined && extra?.properties !== undefined)
    const properties = extra.properties
    const edit = (name: string, value: unknown) => ({
        ...extra,
        properties: properties.map((property) =>
            property.name === name ? { ...property, value } : property
        ),
    })
    const layer = (objects: typeof raw) =>
        map.layers.map((entry) =>
            entry.name === 'Dungeon passages' ? { ...entry, objects } : entry
        )
    const regular = raw.filter((entry) => entry !== extra)
    for (const malformed of [
        edit('direction', 'up'),
        edit('destinationPassageId', main.destinationPassageId),
        edit('alternate', false),
    ]) {
        expect(() =>
            readDungeonMapData(
                { ...map, layers: layer([...regular, malformed]) },
                upper
            )
        ).toThrow('Invalid')
    }
    expect(() =>
        readDungeonMapData(
            {
                ...map,
                layers: layer([...raw, edit('id', 'duplicate-alternate')]),
            },
            upper
        )
    ).toThrow('Invalid dungeon passage set')
    expect(() =>
        readDungeonMapData(
            { ...map, properties: [], layers: layer([extra]) },
            CENTER_LOCATION_ID
        )
    ).toThrow('Invalid alternate staircase')
})
