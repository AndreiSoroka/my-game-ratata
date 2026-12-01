import {
    cartApproachPoint,
    CENTER_LOCATION_ID,
    containerBounds,
    MARKET_CART_ANCHOR,
    MARKET_CART_ID,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { NavigationService } from '../src/game/navigation'
import { buildGrid, readTiledMap } from '../src/game/navigationGrid'
import { containsPoint } from '../src/game/resourcePlacement'
import { WorldInventory } from '../src/game/worldInventory'
import { chestNavigation } from './chestTestHelpers'
import { required } from './containerTestHelpers'

const anchor = { x: 184, y: 104 }

function obstructedBerth(withDepthProp = false) {
    const map = readTiledMap({
        width: 20,
        height: 20,
        tilewidth: 16,
        tileheight: 16,
        properties: [{ name: 'roadCells', value: '124:15' }],
        layers: [
            {
                name: 'City anchors',
                type: 'objectgroup',
                objects: [
                    {
                        ...anchor,
                        type: 'city_anchor',
                        properties: [
                            { name: 'anchorId', value: MARKET_CART_ANCHOR },
                        ],
                    },
                ],
            },
            {
                name: 'World interactions',
                type: 'objectgroup',
                objects: [
                    {
                        x: 176,
                        y: 96,
                        width: 16,
                        height: 16,
                        type: 'sign',
                        properties: [
                            { name: 'interactionId', value: 'market-sign' },
                            { name: 'text', value: 'Market' },
                        ],
                    },
                ],
            },
            {
                name: 'Depth props',
                type: 'objectgroup',
                objects: withDepthProp
                    ? [
                          {
                              x: 128,
                              y: 96,
                              width: 16,
                              height: 16,
                              type: 'depth_prop',
                          },
                      ]
                    : [],
            },
        ],
    })
    return new NavigationService(buildGrid(CENTER_LOCATION_ID, map))
}

describe('market cart placement', () => {
    it('avoids a walkable sign and chooses the first equally close clear road berth', () => {
        const navigation = obstructedBerth()
        expect(navigation.isSolidTile(navigation.worldToTile(anchor))).toBe(
            false
        )
        expect(
            new WorldInventory(navigation)
                .snapshotChests()
                .find(({ id }) => id === MARKET_CART_ID)
        ).toMatchObject({ position: { x: 152, y: anchor.y } })
    })

    it('rejects a berth whose approach overlaps a non-interactive depth prop', () => {
        expect(
            new WorldInventory(obstructedBerth(true))
                .snapshotChests()
                .find(({ id }) => id === MARKET_CART_ID)
        ).toMatchObject({ position: { x: 216, y: anchor.y } })
    })

    it.each(['portal.1', 'resource.fiber'])(
        'leaves room for an approach reserved by %s',
        (id) => {
            const navigation = obstructedBerth()
            navigation.grid.cityAnchors = {
                ...navigation.grid.cityAnchors,
                [id]: { x: 136, y: anchor.y },
            }
            expect(
                new WorldInventory(navigation)
                    .snapshotChests()
                    .find(({ id }) => id === MARKET_CART_ID)
            ).toMatchObject({ position: { x: 216, y: anchor.y } })
        }
    )

    it('leaves a fixed container in place when no legal cart berth remains', () => {
        const navigation = chestNavigation()
        navigation.grid.cityAnchors = { [MARKET_CART_ANCHOR]: anchor }
        navigation.grid.roads = new Set([130, 131, 132])
        navigation.grid.containers = [
            {
                id: 'supply-barrel',
                kind: 'barrel',
                propId: 'supply-prop',
                title: 'Supplies',
                bounds: containerBounds(
                    cartApproachPoint(anchor, 'right', 'front')
                ),
                contents: [],
            },
        ]
        const chests = new WorldInventory(navigation).snapshotChests()
        expect(chests.some(({ id }) => id === MARKET_CART_ID)).toBe(false)
        expect(chests.some(({ id }) => id === 'supply-barrel')).toBe(true)
    })

    it('keeps the authored parking point and generates chests clear of its approaches', () => {
        const navigation = chestNavigation()
        const berth = { x: 88, y: 72 }
        navigation.grid.cityAnchors = { [MARKET_CART_ANCHOR]: berth }
        navigation.grid.roads = new Set([0])
        const chests = new WorldInventory(navigation).snapshotChests()
        expect(chests.find(({ id }) => id === MARKET_CART_ID)).toMatchObject({
            position: berth,
        })
        const generated = required(
            chests.find(({ id }) => id === 'chest_forest_1')
        )
        for (const side of ['front', 'rear'] as const) {
            expect(
                containsPoint(
                    containerBounds(generated.position),
                    cartApproachPoint(berth, 'right', side)
                )
            ).toBe(false)
        }
    })
})
