import type { Vector2 } from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { dungeonChestSpawns } from '../../../scripts/generate-dungeon-chests.mjs'
import { createWorldChests } from '../src/game/chestInteraction'
import { NavigationService } from '../src/game/navigation'
import { generateChestContents } from '../src/game/worldInventoryHelpers'

it.each([
    [0.025, 'boots'],
    [0.075, 'warrior_boots'],
    [0.125, 'traveler_boots'],
    [0.175, 'padded_armor'],
    [0.225, 'chainmail'],
    [0.299_999, 'scout_jacket'],
    [0.3, undefined],
] as const)(
    'uses one dungeon gear roll of %s to select %s',
    (roll, selected) => {
        const rolls = [0, 0, roll]
        const random = () => rolls.shift() ?? 1
        const expected = ['simple_sword', 'food']
        if (selected !== undefined) {
            expected.push(selected)
        }
        expect(
            generateChestContents(false, random, true).map(
                (item) => item.itemId
            )
        ).toEqual(expected)
        expect(rolls).toEqual([])
    }
)

it.each([
    {
        name: 'moves a chest three tiles from a tower landing to the fourth tile',
        direction: 'down',
        position: { x: 104, y: 8 },
        arrival: { x: 104, y: 24 },
        triggerRadius: 7,
        neighbor: { x: 6, y: 5 },
        canPlace: true,
    },
    {
        name: 'protects the whole landing tile when arrival sits at its edge',
        direction: 'down',
        position: { x: 104, y: 8 },
        arrival: { x: 104, y: 16 },
        triggerRadius: 7,
        neighbor: { x: 6, y: 5 },
        canPlace: true,
    },
    {
        name: 'clears the third diagonal tile to the left of stairs leading up',
        direction: 'up',
        position: { x: 160, y: 136 },
        arrival: { x: 160, y: 152 },
        triggerRadius: 12,
        neighbor: { x: 5, y: 4 },
        canPlace: true,
    },
    {
        name: 'clears the third diagonal tile to the right of stairs leading down',
        direction: 'down',
        position: { x: 48, y: 136 },
        arrival: { x: 48, y: 120 },
        triggerRadius: 12,
        neighbor: { x: 7, y: 4 },
        canPlace: true,
    },
    {
        name: 'skips the generated chest when all walkable tiles are too close',
        direction: 'up',
        position: { x: 160, y: 136 },
        arrival: { x: 160, y: 152 },
        triggerRadius: 12,
        neighbor: { x: 7, y: 4 },
        canPlace: false,
    },
] as const)(
    '$name',
    ({ direction, position, arrival, triggerRadius, neighbor, canPlace }) => {
        const width = 20
        const height = 20
        const solid = Array<boolean>(width * height).fill(true)
        for (const { x, y } of [{ x: 6, y: 4 }, neighbor]) {
            solid[y * width + x] = false
        }
        const nav = new NavigationService({
            id: 'dungeon-chest-spawns',
            width,
            height,
            tileWidth: 16,
            tileHeight: 16,
            solid,
            solidLayerNames: [],
            dungeonPassages: [
                {
                    id: 'passage',
                    destinationLocationId: 'other-floor',
                    destinationPassageId: 'return',
                    direction,
                    position,
                    arrival,
                    triggerRadius,
                },
            ],
        })

        const chest = createWorldChests(nav, nav.grid.id, () => 0).get(
            'chest_forest_1'
        )

        expect(chest?.position).toEqual(
            canPlace ? nav.tileToWorld(neighbor) : undefined
        )
    }
)

const anchor = { x: 50, y: 43 }
const distant = { x: 54, y: 47 }

it.each([
    { name: 'diagonal', nearby: { x: 47, y: 40 } },
    { name: 'axis', nearby: { x: 47, y: 43 } },
])(
    'relocates the second dungeon chest beyond the third $name cell',
    ({ nearby }) => {
        const navigation = chestCluster(nearby, true)
        const expected = [
            { id: 'chest_forest_1', position: navigation.tileToWorld(anchor) },
            { id: 'chest_forest_2', position: navigation.tileToWorld(distant) },
        ]

        expect(dungeonChests(navigation)).toEqual(expected)
        expect(previewChests(navigation)).toEqual(expected)
    }
)

it('omits dungeon chests if every remaining tile is within three cells', () => {
    const navigation = chestCluster({ x: 47, y: 40 }, false)
    const expected = [
        { id: 'chest_forest_1', position: navigation.tileToWorld(anchor) },
    ]

    expect(dungeonChests(navigation)).toEqual(expected)
    expect(previewChests(navigation)).toEqual(expected)
})

it('keeps the previous surface placements on the same clustered floor', () => {
    const nearby = { x: 47, y: 40 }
    const navigation = chestCluster(nearby, true, 'surface-test')
    const chests = createWorldChests(navigation, navigation.grid.id, () => 0)

    expect(chests.size).toBe(5)
    expect(chests.get('chest_forest_1')?.position).toEqual(
        navigation.tileToWorld(anchor)
    )
    expect(chests.get('chest_forest_2')?.position).toEqual(
        navigation.tileToWorld(nearby)
    )
})

function chestCluster(
    nearby: Vector2,
    hasDistant: boolean,
    id = 'dungeon-chest-spacing'
): NavigationService {
    const width = 80
    const height = 80
    const solid = Array<boolean>(width * height).fill(true)
    const pairs = hasDistant ? [anchor, nearby, distant] : [anchor, nearby]
    for (const { x, y } of pairs) {
        solid[y * width + x] = false
        solid[y * width + x + 1] = false
    }

    return new NavigationService({
        id,
        width,
        height,
        tileWidth: 16,
        tileHeight: 16,
        solid,
        solidLayerNames: ['Collision'],
    })
}

function dungeonChests(navigation: NavigationService) {
    return [
        ...createWorldChests(
            navigation,
            navigation.grid.id,
            () => 0,
            true
        ).values(),
    ].map(({ id, position }) => ({ id, position }))
}

function previewChests({ grid }: NavigationService) {
    const source = {
        width: grid.width,
        height: grid.height,
        tilewidth: grid.tileWidth,
        tileheight: grid.tileHeight,
        layers: [
            {
                name: 'Collision',
                type: 'tilelayer',
                properties: [{ name: 'solid', value: true }],
                data: grid.solid.map(Number),
            },
        ],
    }
    return dungeonChestSpawns(grid.id, source, {
        collapses: [],
        spikes: new Map(),
    })
}
