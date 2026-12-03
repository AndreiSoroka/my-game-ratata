import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    type GameEventPayload,
    type Vector2,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { dungeonHoleGid } from '../../../scripts/generate-dungeon-collapses.mjs'
import { resolveDungeonFloorMovement } from '../src/game/dungeonFloorMovement'
import { dungeonSpikesGid } from '../src/game/dungeonSpikes'
import { readTiledMap } from '../src/game/navigationGrid'
import { isOpenDungeonHole } from '../src/game/pathfinding'
import { isInsideTravelZone } from '../src/game/travelZone'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'
import { chestHero } from './chestTestHelpers'

function fixture() {
    const maps = new WorldMaps({ profile: 'debug', seed: 'ratata-debug' })
    const world = new WorldLocations(
        maps.navigation(CENTER_LOCATION_ID),
        undefined,
        maps
    )
    return { maps, world }
}

function isOutsideRooms(maps: WorldMaps, id: string) {
    const asset = maps.asset(maps.epoch, id)
    assert(asset !== undefined)
    const rooms = readTiledMap(JSON.parse(asset.body)).layers.find(
        ({ name }) => name === 'Dungeon rooms'
    )?.objects
    assert(rooms !== undefined && rooms.length > 0)
    return (position: Vector2) =>
        rooms.every(
            (room) =>
                !isInsideTravelZone(position, {
                    position: room,
                    triggerBounds: room,
                })
        )
}

it('reveals a generated corridor spike when a traveler walks through its cell', () => {
    const { maps, world } = fixture()
    const id = DEBUG_PROCEDURAL_CAVE_ID
    const outsideRooms = isOutsideRooms(maps, id)
    const plate = maps
        .spikeDefinitions(id)
        .find(({ position }) => outsideRooms(position))
    assert(plate !== undefined, 'The fixture includes a corridor spike')
    const location = world.get(id)
    const { navigation } = location
    const { x, y } = plate.position
    const { tileWidth } = navigation.grid
    const from = { x: x - tileWidth, y }
    const to = { x: x + tileWidth, y }
    expect(navigation.isSolidTile(navigation.worldToTile(from))).toBe(false)
    expect(navigation.isSolidTile(navigation.worldToTile(to))).toBe(false)
    const traveler = chestHero('Corridor walker', to)
    traveler.locationId = id
    traveler.hp = 120
    const events: GameEventPayload[] = []
    resolveDungeonFloorMovement(location, traveler, [{ from, to }], false, {
        characters: new Map([[traveler.id, traveler]]),
        now: 10_000,
        onEvents: (resolved) => events.push(...resolved),
        world,
    })
    expect(events).toContainEqual({
        kind: 'dungeon_spikes',
        objectId: plate.id,
        locationId: id,
        position: plate.position,
        activatedAt: 10_000,
    })
    expect(traveler.hp).toBe(70)
    expect(location.spikes?.map(({ reveal }) => reveal)).toContainEqual({
        id: plate.id,
        cells: [
            {
                index: plate.index,
                floorGid: dungeonSpikesGid,
                wallGid: 0,
                surfaceGid: plate.surfaceGid,
                solid: false,
            },
        ],
    })
})

it('opens a generated corridor collapse and carries the traveler to its linked landing', () => {
    const { maps, world } = fixture()
    const id = `${DEBUG_PROCEDURAL_CAVE_ID}-floor-4`
    const outsideRooms = isOutsideRooms(maps, id)
    const location = world.get(id)
    const collapse = location.collapses?.find(({ definition }) =>
        outsideRooms(definition.position)
    )
    assert(collapse !== undefined, 'The fixture includes a corridor collapse')
    const { position, destination, destinationLocationId, cell } =
        collapse.definition
    const traveler = chestHero('Corridor fall', position)
    traveler.locationId = id
    const events = collapse.resolveMovement(traveler, [], false, {
        characters: new Map([[traveler.id, traveler]]),
        now: 10_000,
        world,
    })
    expect(events?.some(({ kind }) => kind === 'dungeon_fall')).toBe(true)
    expect(traveler).toMatchObject({
        alive: true,
        locationId: destinationLocationId,
        position: destination,
    })
    expect(collapse.reveal?.cells).toMatchObject([
        { index: cell, floorGid: dungeonHoleGid },
    ])
    const { navigation } = location
    expect(
        isOpenDungeonHole(navigation.grid, navigation.worldToTile(position))
    ).toBe(true)
})
