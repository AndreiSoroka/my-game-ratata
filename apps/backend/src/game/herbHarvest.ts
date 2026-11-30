import {
    type AdventureResourceNode,
    type GameEventPayload,
    HERB_ITEM_IDS,
    type HerbKind,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import {
    herbHarvestYield,
    herbRank,
    knowsHerbalism,
    maximumHerbYield,
    recordHerbHarvest,
} from './herbalism'
import { herbContact } from './herbPoison'
import {
    addInventoryItems,
    canAddInventoryItems,
    createItemInstance,
} from './inventory'
import { resetMartyrStreak } from './martyr'
import { setAuthoredNotice } from './notices'

export function gatherHerb(
    actor: GameCharacter,
    state: PlayerAdventure,
    node: AdventureResourceNode,
    kind: HerbKind,
    now: number,
    random: () => number,
    regrowMs?: number
): GameEventPayload[] {
    const itemId = HERB_ITEM_IDS[kind]
    const rank = herbRank(actor, kind)
    const maximum = maximumHerbYield(kind, rank)
    if (
        !canAddInventoryItems(actor.inventory, [
            { instanceId: 'harvest-preview', itemId, quantity: maximum },
        ])
    ) {
        setAuthoredNotice(state, 'resource.noSpace')
        return []
    }
    const quantity = herbHarvestYield(kind, rank, random)
    if (
        !addInventoryItems(actor.inventory, [
            createItemInstance(itemId, quantity),
        ])
    ) {
        return []
    }
    resetMartyrStreak(actor)
    depleteHerb(node, now, regrowMs)
    state.gatherAllowedAt = now + 800
    recordHerbHarvest(actor, kind)
    if (knowsHerbalism(actor)) {
        setAuthoredNotice(state, `resource.herbGathered.${kind}`, { quantity })
    } else {
        setAuthoredNotice(state, 'resource.unknownHerbGathered')
    }
    return kind === 'poisonous' ? herbContact(actor, now, rank) : []
}

export function depleteHerb(
    node: AdventureResourceNode,
    now: number,
    regrowMs = 20 * 60_000
): void {
    node.remaining = 0
    node.phase = 'depleted'
    node.readyAt = now + regrowMs
}

export function canGatherNode(
    node: AdventureResourceNode,
    now: number
): boolean {
    return (
        node.remaining > 0 ||
        (node.herbKind !== undefined &&
            node.readyAt !== undefined &&
            now >= node.readyAt)
    )
}

export function refreshHerbPlants(
    nodes: readonly AdventureResourceNode[],
    now: number
): void {
    for (const node of nodes) {
        if (
            node.herbKind !== undefined &&
            node.remaining === 0 &&
            canGatherNode(node, now)
        ) {
            node.remaining = 1
            node.phase = 'ready'
            delete node.readyAt
        }
    }
}
