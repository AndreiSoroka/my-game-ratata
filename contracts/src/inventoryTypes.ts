import type { Vector2 } from './index'
import type { EquipmentSlotId, ItemId } from './inventory'
import type { LightSourceKind } from './portableLights'
export interface ItemInstanceSnapshot {
    quantity?: number
    durability?: number
    instanceId: string
    itemId: ItemId
}

export interface WorldItemSnapshot {
    quantity?: number
    id: string
    itemId: ItemId
    position: Vector2
}

export type EquipmentSnapshot = Partial<
    Record<EquipmentSlotId, ItemInstanceSnapshot>
>

export interface CharacterInventorySnapshot {
    equipment: EquipmentSnapshot
    inventory: ItemInstanceSnapshot[]
    /** Equipped light visibly carried by a living character. */
    lightSource?: LightSourceKind
}
