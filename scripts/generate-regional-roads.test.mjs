import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { readRoadCells } from '../apps/backend/src/game/navigationRoads.ts'
import {
    CENTER_LOCATION_ID,
    getWorldLocationDefinition,
    WORLD_LOCATION_DEFINITIONS,
    WORLD_LOCATION_ENGLISH_NAMES,
    worldLocationEnglishName,
    worldLocationId,
    worldLocationNeighbor,
} from '../contracts/src/world.ts'

const layer = (map, name) => map.layers.find((entry) => entry.name === name)
const property = (object, key) =>
    object.properties.find((entry) => entry.name === key)?.value

function roadSign(map, locationId, direction) {
    const key = `authored.sign.${locationId}-${direction}-road.name`
    const signs = layer(map, 'World interactions').objects.filter(
        (object) =>
            object.type === 'sign' && property(object, 'nameMessageKey') === key
    )
    assert.equal(signs.length, 1, key)
    return signs[0]
}

function assertEdgeRoad(map, direction, expected) {
    const { width, height } = map
    const terrain = layer(map, 'Paths and ponds').data
    const collision = layer(map, 'Collision').data
    const roads = readRoadCells(property(map, 'roadCells'), width * height)
    const { firstgid } = map.tilesets.find(({ source }) =>
        source.endsWith('/plains.json')
    )
    const { firstgid: waterGid } = map.tilesets.find(({ source }) =>
        source.endsWith('/water.json')
    )
    for (let inset = 0; inset < 4; inset += 1) {
        const x = direction === 'east' ? width - 1 - inset : inset
        const centerY = Math.floor(height / 2)
        for (let y = centerY - 1; y <= centerY + 1; y += 1) {
            const cell = y * width + x
            const hasRoadTerrain =
                terrain[cell] >= firstgid && terrain[cell] < waterGid
            assert.equal(roads.has(cell), expected, `${direction} ${x},${y}`)
            assert.equal(hasRoadTerrain, expected, `${direction} ${x},${y}`)
            assert.equal(collision[cell], 0, `${direction} ${x},${y}`)
        }
    }
}

test('adding a territory across the region edge connects roads and names both destinations', async () => {
    const center = getWorldLocationDefinition(CENTER_LOCATION_ID)
    const border = WORLD_LOCATION_DEFINITIONS.filter(
        ({ row }) => row === center.row
    ).reduce((eastmost, location) =>
        location.column > eastmost.column ? location : eastmost
    )
    assert.equal(worldLocationNeighbor(border.id, 'east'), undefined)

    const shippedMap = JSON.parse(
        readFileSync(
            new URL(
                `../apps/frontend/public/game/map/${border.id}.json`,
                import.meta.url
            ),
            'utf8'
        )
    )
    assertEdgeRoad(shippedMap, 'east', false)
    const oldSign = roadSign(shippedMap, border.id, 'east')
    assert.equal(oldSign.name, 'Конец дороги')
    assert.equal(property(oldSign, 'text'), 'Дальше живут драконы.')

    const neighbor = {
        id: worldLocationId(border.column + 1, border.row),
        column: border.column + 1,
        row: border.row,
        name: 'Речной перевал',
        biome: 'wilds',
        dangerLevel: border.dangerLevel + 1,
    }

    // Load the authored sign catalog after extending the world in this test process.
    WORLD_LOCATION_DEFINITIONS.push(neighbor)
    WORLD_LOCATION_ENGLISH_NAMES[neighbor.id] = 'River Pass'
    const { generateWorldMap } = await import('./generate-map.mjs')
    const { worldSignMessages } =
        await import('../contracts/src/worldSignText.ts')

    const existingMap = generateWorldMap(border)
    const newMap = generateWorldMap(neighbor)
    for (const [map, location, direction, destination] of [
        [existingMap, border, 'east', neighbor],
        [newMap, neighbor, 'west', border],
    ]) {
        assert.equal(worldLocationNeighbor(location.id, direction), destination)
        assertEdgeRoad(map, direction, true)
        const sign = roadSign(map, location.id, direction)
        const english = worldLocationEnglishName(destination.id)
        assert.equal(sign.name, destination.name)
        assert.equal(property(sign, 'text'), `Переход — ${destination.name}.`)
        assert.equal(
            worldSignMessages[property(sign, 'nameMessageKey')][1],
            english
        )
        assert.equal(
            worldSignMessages[property(sign, 'textMessageKey')][1],
            `Next area — ${english}.`
        )
    }

    assertEdgeRoad(newMap, 'east', false)
    const newEndSign = roadSign(newMap, neighbor.id, 'east')
    assert.equal(newEndSign.name, 'Конец дороги')
    assert.equal(property(newEndSign, 'text'), 'Дальше живут драконы.')
})
