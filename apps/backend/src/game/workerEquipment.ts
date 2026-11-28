import type { GameCharacter } from './character'
import type { InventoryItemInstance } from './inventory'

const issuedFieldWorkerEquipment = new WeakMap<
    GameCharacter,
    ReadonlySet<string>
>()

export function registerFieldWorkerEquipment(actor: GameCharacter): void {
    issuedFieldWorkerEquipment.set(
        actor,
        new Set(Object.values(actor.equipment).map((item) => item.instanceId))
    )
}

export function isIssuedFieldWorkerEquipment(
    actor: GameCharacter,
    item: InventoryItemInstance
): boolean {
    return issuedFieldWorkerEquipment.get(actor)?.has(item.instanceId) === true
}
