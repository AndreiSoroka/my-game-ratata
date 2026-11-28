import { INVENTORY_CAPACITY } from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { observeHerbItem } from '../src/game/herbObservation'
import {
    addInventoryItems,
    compactHerbInventory,
    createItemInstance,
    type InventoryItemInstance,
    itemQuantity,
    registerUntrainedBag,
    transferInventoryItem,
} from '../src/game/inventory'
import { RewardReservations } from '../src/game/rewardReservations'

it('needs one bag slot per unknown unit and preserves both sides of a failed transfer', () => {
    const plant = createItemInstance('poisonous_herb', 9)
    const chest = [plant]
    const bag = Array.from({ length: INVENTORY_CAPACITY - 8 }, () =>
        createItemInstance('wood')
    )
    registerUntrainedBag(bag)

    expect(transferInventoryItem(chest, bag, plant.instanceId)).toBeUndefined()
    expect(chest).toEqual([plant])
    expect(bag).toHaveLength(INVENTORY_CAPACITY - 8)
    bag.pop()
    expect(transferInventoryItem(chest, bag, plant.instanceId)).toEqual(plant)
    expect(chest).toHaveLength(0)
    expect(bag).toHaveLength(INVENTORY_CAPACITY)
    const transferred = bag.slice(-9)
    expect(transferred.map(itemQuantity)).toEqual(Array(9).fill(1))
    expect(new Set(transferred.map(({ instanceId }) => instanceId)).size).toBe(
        9
    )
    for (const item of transferred) {
        expect(item.instanceId).not.toContain('poisonous')
        expect(observeHerbItem(item, false).itemId).toBe('unknown_herb')
        expect(observeHerbItem(item, true).itemId).toBe('poisonous_herb')
    }
})

it('compacts a trained bag to legal stacks and leaves reserved instances intact until release', () => {
    const first = createItemInstance('common_herb')
    const second = createItemInstance('common_herb')
    const bag: InventoryItemInstance[] = [first, second]
    registerUntrainedBag(bag)
    expect(
        addInventoryItems(bag, [createItemInstance('common_herb', 13)])
    ).toBe(true)
    expect(bag).toHaveLength(15)
    const reservations = new RewardReservations()
    const wallet = { gold: 0 }
    expect(
        reservations.reserve('quest', { inventory: bag, wallet }, 0, [
            { instanceId: first.instanceId, quantity: 1 },
            { instanceId: second.instanceId, quantity: 1 },
        ])
    ).toBe(true)

    compactHerbInventory(bag)
    expect(bag[0]).toBe(first)
    expect(bag[1]).toBe(second)
    expect(bag.map(itemQuantity)).toEqual([1, 1, 9, 4])
    expect(reservations.valid('quest')).toBe(true)
    expect(reservations.release('quest')).toBe(true)
    expect(bag.map(itemQuantity)).toEqual([9, 6])
    expect(bag[0]?.instanceId).toBe(first.instanceId)
})
