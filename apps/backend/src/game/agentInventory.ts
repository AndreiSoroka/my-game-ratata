import type {
    CancelEquipmentClientMessage,
    ChestClientMessage,
    EquipmentActionClientMessage,
    InventoryActionClientMessage,
    PickupItemClientMessage,
} from '@my-game-ratata/contracts'

import type { AgentDecisionResult, CompanionWorld } from './agentDecisions'
import { applyAgentPickup } from './agentPickup'
import type { GameCharacter } from './character'
import {
    isChestCommand,
    isChestCommandType,
    parseChestCommand,
} from './chestCommands'
import { isNpcIdle } from './idleNpcSpacing'
import { allowsNpcEquipmentDecision } from './npcLootPolicy'
import { NPC_OBSERVATION_RADIUS } from './queries'
import { parsePickupCommand } from './worldPickup'

type InventoryDecision = ChestClientMessage | PickupItemClientMessage

export function isInventoryDecision(message: {
    type: string
}): message is InventoryDecision {
    return message.type === 'pickup_item' || isChestCommand(message)
}

export function isInventoryDecisionType(type: unknown): boolean {
    return type === 'pickup_item' || isChestCommandType(type)
}

export function parseInventoryDecision(
    record: Record<string, unknown>
): InventoryDecision | undefined {
    return record['type'] === 'pickup_item'
        ? parsePickupCommand(record)
        : parseChestCommand(record)
}

export function applyAgentInventory(
    actor: GameCharacter,
    message: InventoryDecision,
    world: CompanionWorld,
    now: number
): AgentDecisionResult {
    if (message.type === 'pickup_item') {
        return applyAgentPickup(actor, message.worldItemId, world, now)
    }
    if (world.chestActions === undefined) {
        return {
            accepted: false,
            error: 'Chest service unavailable',
            events: [],
        }
    }
    if (world.chestActions.handleResult !== undefined) {
        return world.chestActions.handleResult(actor, message, now)
    }
    return {
        accepted: true,
        error: null,
        events: world.chestActions.handle(actor, message, now),
        chest: world.chestActions.snapshot(actor, now),
    }
}

export function applyAgentItemUse(
    actor: GameCharacter,
    decision:
        | CancelEquipmentClientMessage
        | EquipmentActionClientMessage
        | InventoryActionClientMessage,
    world: CompanionWorld,
    now: number
): AgentDecisionResult {
    if (decision.type !== 'cancel_equipment') {
        if (!allowsNpcEquipmentDecision(actor, decision)) {
            return rejectItemUse(
                'This character cannot use the item or prefers to keep the current equipment'
            )
        }
        if (
            usesLoot(decision) &&
            (!isNpcIdle(actor, now) ||
                world.findVisibleTarget(actor, NPC_OBSERVATION_RADIUS, now) !==
                    undefined)
        ) {
            return rejectItemUse(
                'Loot use requires a pause in combat and movement'
            )
        }
    }
    return (
        world.requestInventoryAction?.(actor, decision, now) ??
        rejectItemUse('Inventory service unavailable')
    )
}

function usesLoot(
    decision: EquipmentActionClientMessage | InventoryActionClientMessage
): boolean {
    return (
        decision.type === 'equipment_action' ||
        decision.action === 'equip' ||
        decision.action === 'eat'
    )
}

function rejectItemUse(error: string): AgentDecisionResult {
    return { accepted: false, error, events: [] }
}
