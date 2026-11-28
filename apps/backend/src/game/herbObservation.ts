import {
    type AdventureResourceNode,
    isHerbItemId,
    type ItemId,
} from '@my-game-ratata/contracts'

export function observedHerbItemId(
    itemId: ItemId,
    identified: boolean
): ItemId {
    return !identified && isHerbItemId(itemId) ? 'unknown_herb' : itemId
}

export function observeHerbItem<T extends { itemId: ItemId }>(
    item: T,
    identified: boolean
): T {
    const itemId = observedHerbItemId(item.itemId, identified)
    return itemId === item.itemId ? item : { ...item, itemId }
}

export function observeHerbResource(
    node: AdventureResourceNode,
    identified: boolean
): AdventureResourceNode {
    if (identified || node.herbKind === undefined) {
        return node
    }
    const visible = { ...node }
    delete visible.herbKind
    return visible
}
