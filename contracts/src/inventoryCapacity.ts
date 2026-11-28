import { INVENTORY_CAPACITY, ITEM_DEFINITIONS, type ItemId } from './inventory'
import type { ItemInstanceSnapshot } from './inventoryTypes'

/** Predicts whether the entire item fits; the server still validates transfers. */
export function canAcceptInventoryItem(
    inventory: readonly ItemInstanceSnapshot[],
    item: ItemInstanceSnapshot,
    capacity = INVENTORY_CAPACITY,
    unknownHerbsUseIndividualSlots = true
): boolean {
    const quantity = item.quantity ?? 1
    const maxStack = observedStackSize(
        item.itemId,
        unknownHerbsUseIndividualSlots
    )
    if (
        !Number.isSafeInteger(quantity) ||
        quantity <= 0 ||
        inventory.length > capacity
    ) {
        return false
    }
    let space = (capacity - inventory.length) * maxStack
    for (const existing of inventory) {
        if (!validStack(existing)) {
            return false
        }
        if (existing.itemId === item.itemId && item.itemId !== 'unknown_herb') {
            space += maxStack - (existing.quantity ?? 1)
        }
    }
    return quantity <= space
}

function observedStackSize(
    itemId: ItemId,
    unknownHerbsUseIndividualSlots: boolean
): number {
    return itemId === 'unknown_herb' && unknownHerbsUseIndividualSlots
        ? 1
        : (ITEM_DEFINITIONS[itemId].maxStack ?? 1)
}

function validStack(item: ItemInstanceSnapshot): boolean {
    const amount = item.quantity ?? 1
    return (
        Number.isSafeInteger(amount) &&
        amount > 0 &&
        amount <= (ITEM_DEFINITIONS[item.itemId].maxStack ?? 1)
    )
}
