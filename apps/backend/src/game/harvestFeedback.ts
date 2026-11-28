import {
    type AdventureResourceNode,
    type GameEventPayload,
    type GatherOperation,
    ITEM_DEFINITIONS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { InventoryItemInstance } from './inventory'
import { withWorldSound } from './worldSound'

export function gatherResultText(
    node: AdventureResourceNode,
    operation: GatherOperation,
    outputs: InventoryItemInstance[],
    complete: boolean,
    broken: boolean
): string {
    const toolNotice = broken
        ? ' Инструмент сломан — кузнец сможет починить.'
        : ''
    if (!complete) {
        return `Дерево надрублено.${toolNotice}`
    }
    const reward =
        operation === 'cut_sapling'
            ? 'Саженец удалён без добычи.'
            : outputs
                  .map(
                      (item) =>
                          `${ITEM_DEFINITIONS[item.itemId].name} +${String(item.quantity ?? 1)}`
                  )
                  .join('. ') + '.'
    return `${reward}${node.phase === 'stump' ? ' Остался пень.' : ''}${toolNotice}`
}

export function treeChopEvent(
    actor: GameCharacter,
    node: AdventureResourceNode,
    logCompleted: boolean
): GameEventPayload {
    return {
        kind: 'tree_chop',
        actorId: actor.id,
        audienceIds: [actor.id],
        objectId: node.id,
        locationId: node.locationId,
        position: { ...node.position },
        amount: logCompleted ? 1 : 0,
        treeChop: {
            profile: node.treeProfile ?? node.visual ?? 'forest',
            ...(node.propId === undefined ? {} : { propId: node.propId }),
        },
    }
}

export function successfulGatherEvents(
    actor: GameCharacter,
    node: AdventureResourceNode,
    outputs: InventoryItemInstance[],
    text: string,
    collisionBounds: AdventureResourceNode['collisionBounds']
): GameEventPayload[] {
    const events: GameEventPayload[] =
        outputs.length === 0
            ? [{ kind: 'notice', actorId: actor.id, text }]
            : outputs.map((item) => ({
                  kind: 'resource_gather' as const,
                  actorId: actor.id,
                  itemId: item.itemId,
                  amount: item.quantity ?? 1,
                  text,
              }))
    const first = events[0]
    const sourceBounds = collisionBounds ?? node.bounds
    if (
        first !== undefined &&
        (node.source === 'tree' || node.source === 'stone')
    ) {
        withWorldSound(
            first,
            node.source === 'tree' ? 'chop' : 'mine',
            node.locationId,
            node.position,
            sourceBounds === undefined ? {} : { sourceBounds }
        )
    }
    return events
}
