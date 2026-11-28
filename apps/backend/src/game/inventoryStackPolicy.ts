import {
    isHerbItemId,
    ITEM_DEFINITIONS,
    type ItemId,
} from '@my-game-ratata/contracts'

import type { InventoryItemInstance } from './inventoryItems'

const untrainedHerbBags = new WeakSet<readonly InventoryItemInstance[]>()

export function registerUntrainedBag(
    inventory: InventoryItemInstance[]
): InventoryItemInstance[] {
    untrainedHerbBags.add(inventory)
    return inventory
}

export function allowHerbStacks(inventory: InventoryItemInstance[]): void {
    untrainedHerbBags.delete(inventory)
}

export function inventoryStackSize(
    itemId: ItemId,
    destination: readonly InventoryItemInstance[]
): number {
    return untrainedHerbBags.has(destination) && isHerbItemId(itemId)
        ? 1
        : (ITEM_DEFINITIONS[itemId].maxStack ?? 1)
}
