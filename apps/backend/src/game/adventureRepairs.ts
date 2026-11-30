import {
    ITEM_DEFINITIONS,
    itemDurability,
    itemRepairPrice,
    type MarketClientMessage,
    type RepairSnapshot,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import type { MarketResult } from './cityEconomy'
import { rejected } from './cityMarketRules'
import type { InventoryItemInstance } from './inventory'
import { repairItem } from './itemDurability'
import { resetMartyrStreak } from './martyr'
import { availableGold } from './rewardReservations'
import { isIssuedFieldWorkerEquipment } from './workerEquipment'

export function repairSnapshot(
    actor: GameCharacter,
    npcId = 'npc_smith_1'
): RepairSnapshot {
    const equipped = new Set(
        Object.values(actor.equipment).map((item) => item.instanceId)
    )
    const items: RepairSnapshot['items'] = []
    for (const item of [
        ...actor.inventory,
        ...Object.values(actor.equipment),
    ]) {
        const definition = ITEM_DEFINITIONS[item.itemId]
        if (
            definition.maxDurability === undefined ||
            itemRepairPrice(item) === 0
        ) {
            continue
        }
        items.push({
            instanceId: item.instanceId,
            itemId: item.itemId,
            label: definition.name,
            durability: itemDurability(item) ?? definition.maxDurability,
            maxDurability: definition.maxDurability,
            price: repairCharge(actor, item),
            equipped: equipped.has(item.instanceId),
        })
    }
    return {
        npcId,
        items,
        total: items.reduce((sum, item) => sum + item.price, 0),
    }
}

export function repairAdventureItems(
    actor: GameCharacter,
    state: PlayerAdventure,
    message: Extract<MarketClientMessage, { type: 'repair_items' }>
): MarketResult {
    const ids = new Set(message.instanceIds)
    if (ids.size === 0 || ids.size !== message.instanceIds.length) {
        return rejected('Выбери повреждённые вещи для ремонта.')
    }
    const owned = [...actor.inventory, ...Object.values(actor.equipment)]
    const selected = owned.filter((item) => ids.has(item.instanceId))
    if (
        selected.length !== ids.size ||
        selected.some((item) => itemRepairPrice(item) <= 0)
    ) {
        return rejected(
            'Одна из выбранных вещей больше не нуждается в ремонте или отсутствует.'
        )
    }
    const total = selected.reduce(
        (sum, item) => sum + repairCharge(actor, item),
        0
    )
    if (total !== message.expectedTotal) {
        return rejected('Стоимость ремонта изменилась. Проверь предложение.')
    }
    if (availableGold(state) < total) {
        return rejected('Недостаточно золотых для ремонта.')
    }
    resetMartyrStreak(actor)
    state.gold -= total
    for (const item of selected) {
        repairItem(item)
    }
    return { accepted: true, error: null }
}

function repairCharge(actor: GameCharacter, item: InventoryItemInstance) {
    return isIssuedFieldWorkerEquipment(actor, item) ? 0 : itemRepairPrice(item)
}
