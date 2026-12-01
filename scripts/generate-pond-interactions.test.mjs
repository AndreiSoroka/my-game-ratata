import assert from 'node:assert/strict'
import test from 'node:test'

import { getWorldLocationDefinition } from '../contracts/src/world.ts'
import { debugDungeonDefinitions } from './generate-debug-dungeons.mjs'
import { generateDebugSurface } from './generate-debug-map.mjs'
import { generateWorldMap } from './generate-map.mjs'
import {
    createPondDrinkingAreas,
    waterPonds,
} from './generate-pond-interactions.mjs'
import { SMALL_POND_MAX_CELLS } from './generate-world-settings.mjs'

function pond(cells, settings) {
    const width = cells + 2
    const terrain = Array(width * 3).fill(0)
    terrain.fill(110, width + 1, width + cells + 1)
    return { width, height: 3, terrain, settings }
}

test('default pond threshold includes exactly 64 cells and excludes 65', () => {
    assert.equal(SMALL_POND_MAX_CELLS, 64)
    const atLimit = createPondDrinkingAreas(pond(64), () => true)
    assert.equal(atLimit.length, 1)
    assert.deepEqual(atLimit[0].interactionAreas, [
        { x: 16, y: 16, width: 64 * 16, height: 16 },
    ])
    assert.deepEqual(
        createPondDrinkingAreas(pond(65), () => true),
        []
    )
})

test('generator context configures classification without changing pond identity or geometry', () => {
    const settings = { smallPondMaxCells: 8 }
    const standard = createPondDrinkingAreas(pond(8), () => true)
    assert.deepEqual(
        createPondDrinkingAreas(pond(8, settings), () => true),
        standard
    )
    assert.deepEqual(
        createPondDrinkingAreas(pond(9, settings), () => true),
        []
    )
    assert.equal(createPondDrinkingAreas(pond(9), () => true).length, 1)
    assert.deepEqual(
        createPondDrinkingAreas(pond(8, settings), () => false),
        []
    )
})

test('invalid thresholds cannot emit unsupported runtime geometry', () => {
    for (const smallPondMaxCells of [0, -1, 1.5, 65, Infinity, NaN]) {
        assert.throws(
            () =>
                createPondDrinkingAreas(
                    pond(8, { smallPondMaxCells }),
                    () => true
                ),
            /smallPondMaxCells must be between/
        )
    }
})

test('the debug surface has two small and two large lakes, with plants in one of each', () => {
    const definition = getWorldLocationDefinition('map-2-2')
    const map = generateDebugSurface(
        definition,
        debugDungeonDefinitions(definition.id),
        'Test'
    )
    const { ponds, livingPonds, interactions } = inspectPonds(map)
    assert.deepEqual(
        ponds.map((cells) => cells.length).sort((a, b) => a - b),
        [11, 23, 79, 111]
    )
    assert.deepEqual(
        livingPonds.map((cells) => cells.length),
        [23, 111]
    )
    assert.deepEqual(
        waterRocks(map).map(
            (cell) => ponds.find((pond) => pond.includes(cell)).length
        ),
        [23, 111]
    )
    assert.equal(interactions.length, 2)
    assert.deepEqual(
        interactions.map((interaction) => hasPondLife(interaction)),
        [true, false]
    )
    const solid = map.layers.find(({ name }) => name === 'Collision').data
    assert.ok(ponds.every((pond) => pond.every((cell) => solid[cell] > 0)))
})

test('the standard generator deterministically decorates only some actual water bodies', () => {
    const definition = getWorldLocationDefinition('map-0-1')
    const map = generateWorldMap(definition)
    const { ponds, livingPonds, interactions } = inspectPonds(map)
    assert.ok(ponds.length > 1)
    assert.ok(livingPonds.length > 0 && livingPonds.length < ponds.length)
    assert.ok(Math.abs(livingPonds.length - ponds.length / 2) <= 0.5)
    const rocks = waterRocks(map)
    assert.ok(rocks.length > 0)
    assert.ok(
        rocks.every((cell) => livingPonds.some((pond) => pond.includes(cell)))
    )
    assert.deepEqual(inspectPonds(generateWorldMap(definition)), {
        ponds,
        livingPonds,
        interactions,
    })
    for (const interaction of interactions) {
        const areas = JSON.parse(
            interaction.properties.find(
                ({ name }) => name === 'interactionAreas'
            ).value
        )
        const contains = (cell, area) => {
            const x = (cell % map.width) * 16
            const y = Math.floor(cell / map.width) * 16
            return (
                x >= area.x &&
                x < area.x + area.width &&
                y >= area.y &&
                y < area.y + area.height
            )
        }
        assert.equal(
            hasPondLife(interaction),
            livingPonds.some((cells) =>
                cells.some((cell) => areas.some((area) => contains(cell, area)))
            )
        )
    }
})

function inspectPonds(map) {
    const terrain = map.layers.find(
        ({ name }) => name === 'Paths and ponds'
    ).data
    const ponds = waterPonds({ ...map, terrain })
    const vegetation = map.layers
        .find(({ name }) => name === 'Depth props')
        .objects.filter(({ name }) => name === 'pond plants')
    const plants = vegetation.map(
        ({ x, y }) => Math.floor(y / 16) * map.width + x / 16
    )
    const interactions = map.layers
        .find(({ name }) => name === 'World interactions')
        .objects.filter((object) =>
            object.properties.some(({ name }) => name === 'interactionAreas')
        )
    assert.ok(
        plants.every((cell) => ponds.some((cells) => cells.includes(cell)))
    )
    return {
        ponds,
        livingPonds: ponds.filter((cells) =>
            plants.some((cell) => cells.includes(cell))
        ),
        interactions,
    }
}

function waterRocks(map) {
    return map.layers
        .find(({ name }) => name === 'Depth props')
        .objects.filter(({ name }) => name === 'water rock')
        .map(({ x, y }) => Math.floor(y / 16) * map.width + x / 16)
}

function hasPondLife(interaction) {
    return interaction.properties.some(
        ({ name, value }) => name === 'pondLife' && value === true
    )
}
