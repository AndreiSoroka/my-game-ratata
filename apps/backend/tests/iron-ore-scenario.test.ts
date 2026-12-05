import {
    type AdventureResourceNode,
    buildScenarioFromTemplate,
    CENTER_LOCATION_ID,
    INVENTORY_CAPACITY,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { countInventoryItem, createItemInstance } from '../src/game/inventory'
import { RewardReservations } from '../src/game/rewardReservations'
import { required } from './containerTestHelpers'
import { definition, scenarioFixture } from './scenarioTestHelpers'

it('counts only mined ore toward a fixed amount and unloads both products', () => {
    const f = miningTemplate([0.99, 0, 0, 0], 3, 1)
    f.tick(1000)

    expect(f.snapshot().run?.status).toBe('completed')
    expect(f.remaining('target')).toBe(1)
    expect(f.remaining('nearer-stone')).toBe(3)
    expect(f.remaining('farther-vein')).toBe(3)
    expect(f.unloaded()).toEqual(['iron_ore', 'stone', 'stone'])
    expect(f.actor.inventory).toEqual(f.original)
})

it('finishes the pinned vein on an empty final portion', () => {
    const f = miningTemplate([0, 0, 0.99, 0.99], 2)
    f.tick(1000)

    expect(f.snapshot().run?.results[1]).toMatchObject({
        status: 'succeeded',
        stepId: 'gather',
    })
    expect(f.remaining('target')).toBe(0)
    expect(f.remaining('farther-vein')).toBe(3)
    expect(f.unloaded()).toEqual(['iron_ore', 'stone'])
    expect(f.actor.inventory).toEqual(f.original)
})

it('uses the acquired-only unload reaction with one free slot', () => {
    const f = miningTemplate([0, 0], 3, undefined, INVENTORY_CAPACITY - 3)
    f.firstPortion()
    expect(f.actor.inventory).toHaveLength(INVENTORY_CAPACITY - 1)
    f.tick(1000)

    expect(f.snapshot().run?.results).toContainEqual(
        expect.objectContaining({ stepId: 'early-unload', status: 'succeeded' })
    )
    expect(f.remaining('target')).toBe(2)
    expect(f.unloaded()).toEqual(['iron_ore', 'stone'])
    expect(f.actor.inventory).toEqual(f.original)
})

it('preserves an existing full-bag reaction configured to store ore and stone', () => {
    const f = scenarioFixture()
    f.actor.inventory.push(
        ...Array.from({ length: INVENTORY_CAPACITY }, () =>
            createItemInstance('stone')
        )
    )
    f.start({
        ...definition([{ id: 'walk', kind: 'wait', durationMs: 2000 }]),
        sequences: [
            {
                id: 'unload',
                name: 'Unload',
                steps: [
                    {
                        id: 'deposit',
                        kind: 'deposit',
                        itemIds: ['iron_ore', 'stone'],
                        mode: 'acquired',
                    },
                ],
            },
        ],
        reactions: [
            {
                id: 'full',
                trigger: { kind: 'inventory_full' },
                sequenceId: 'unload',
            },
        ],
    })
    f.tick()

    expect(f.snapshot().run?.results).toMatchObject([
        { stepId: 'walk', status: 'skipped' },
        { stepId: 'deposit', status: 'succeeded' },
    ])
    expect(f.actor.inventory).toHaveLength(INVENTORY_CAPACITY)
})

it.each([1, 0])(
    'reports capacity with %i free slots when the acquired products are reserved',
    (freeSlots) => {
        const f = miningTemplate(
            [0, 0],
            3,
            undefined,
            INVENTORY_CAPACITY - 2 - freeSlots
        )
        f.firstPortion()
        const acquired = f.actor.inventory.slice(f.original.length)
        const promises = new RewardReservations()
        expect(
            promises.reserve(
                'reward',
                { inventory: f.actor.inventory, wallet: { gold: 0 } },
                0,
                acquired.map(({ instanceId }) => ({ instanceId, quantity: 1 }))
            )
        ).toBe(true)
        f.tick(85)

        expect(f.snapshot().run?.reasonMessage?.key).toBe(
            'authored.resource.workNoSpacePreserved'
        )
        expect(f.remaining('target')).toBe(2)
        expect(f.unloaded()).toEqual([])
        expect(f.actor.inventory).toEqual([...f.original, ...acquired])
    }
)

function miningTemplate(
    rolls: number[],
    remaining: number,
    amount?: number,
    inventorySize = 2
) {
    const f = scenarioFixture(
        [
            deposit('target', 'iron_ore', 120, remaining),
            deposit('nearer-stone', 'stone', 80, 3),
            deposit('farther-vein', 'iron_ore', 200, 3),
        ],
        30,
        30,
        () => rolls.shift() ?? 0.99
    )
    f.actor.equipment.weapon = createItemInstance('pickaxe')
    const original = [
        createItemInstance('iron_ore'),
        createItemInstance('stone'),
        ...Array.from({ length: inventorySize - 2 }, () =>
            createItemInstance('wheat_seed')
        ),
    ]
    f.actor.inventory.push(...original)
    f.actor.position = { x: 104, y: 80 }
    f.command({ type: 'marker_create' })
    const workMarkerId = required(f.snapshot().markers[0]).id
    const origin = { ...f.actor.position }
    const chest = required(
        f.inventory.snapshotChests().find(({ kind }) => kind !== 'cart')
    )
    f.actor.position = { ...chest.position }
    f.command({ type: 'marker_create' })
    const storageMarkerId = required(f.snapshot().markers[1]).id
    f.actor.position = origin
    f.start({
        ...buildScenarioFromTemplate('miner', 'ore', 'Ore', {
            resource: 'iron_ore',
            workMarkerId,
            storageMarkerId,
            ...(amount === undefined ? {} : { amount }),
        }),
        repeat: 1,
    })
    return {
        ...f,
        original,
        remaining: (id: string) =>
            f.adventure.resourceSnapshot(CENTER_LOCATION_ID, id)[0]?.remaining,
        unloaded: () =>
            f.events
                .flatMap((event) =>
                    event.kind === 'item_stash' ? [event.itemId] : []
                )
                .sort(),
        firstPortion() {
            for (let tick = 0; tick < 200; tick++) {
                f.tick()
                if (countInventoryItem(f.actor.inventory, 'iron_ore') === 2) {
                    return
                }
            }
            throw new Error('Expected the first portion from the ore vein')
        },
    }
}

function deposit(
    id: string,
    kind: 'iron_ore' | 'stone',
    x: number,
    remaining: number
): AdventureResourceNode {
    const bounds = { x: x - 8, y: 72, width: 16, height: 16 }
    return {
        id,
        kind,
        remaining,
        bounds,
        matureBounds: bounds,
        locationId: CENTER_LOCATION_ID,
        position: { x, y: 80 },
        phase: 'ready',
        source: 'stone',
    }
}
