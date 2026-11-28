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
        const progress =
            node.source === 'stone' ? 'Залежь надколота.' : 'Дерево надрублено.'
        return `${progress}${toolNotice}`
    }
    const reward =
        operation === 'cut_sapling'
            ? 'Саженец удалён без добычи.'
            : outputs.length === 0
              ? 'Пустая порода.'
              : outputs
                    .map(
                        (item) =>
                            `${ITEM_DEFINITIONS[item.itemId].name} +${String(item.quantity ?? 1)}`
                    )
                    .join('. ') + '.'
    return `${reward}${node.phase === 'stump' ? ' Остался пень.' : ''}${toolNotice}`
}

export function fieldStrikeEvent(
    actor: GameCharacter,
    node: AdventureResourceNode & { source: 'tree' | 'stone' },
    portionCompleted: boolean,
    yieldedItems: boolean
): GameEventPayload {
    const shared = {
        actorId: actor.id,
        audienceIds: [actor.id],
        objectId: node.id,
        locationId: node.locationId,
        position: { ...node.position },
        amount: yieldedItems ? 1 : 0,
    }
    const artwork = node.propId === undefined ? {} : { propId: node.propId }
    return node.source === 'stone'
        ? {
              ...shared,
              kind: 'stone_mine',
              stoneMine: {
                  ...artwork,
                  ...(portionCompleted && !yieldedItems ? { empty: true } : {}),
              },
          }
        : {
              ...shared,
              kind: 'tree_chop',
              treeChop: {
                  ...artwork,
                  profile: node.treeProfile ?? node.visual ?? 'forest',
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
