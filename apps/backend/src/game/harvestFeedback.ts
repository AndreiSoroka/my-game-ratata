import {
    type AdventureMaterial,
    type AdventureResourceNode,
    type AuthoredPhrase,
    authoredPhrase,
    type GameEventPayload,
    type GatherOperation,
    ITEM_DEFINITIONS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { InventoryItemInstance } from './inventory'
import { withWorldSound } from './worldSound'

export function gatherResultNotice(
    node: AdventureResourceNode,
    operation: GatherOperation,
    outputs: InventoryItemInstance[],
    complete: boolean,
    broken: boolean
): AuthoredPhrase {
    const [first, ...following] = gatherResultSentences(
        node,
        operation,
        outputs,
        complete
    )
    if (complete && node.phase === 'stump') {
        following.push(authoredPhrase('resource.stumpRemains'))
    }
    if (broken) {
        following.push(authoredPhrase('resource.toolBroke'))
    }
    return following.length === 0
        ? first
        : {
              text: [first, ...following].map(({ text }) => text).join(' '),
              textMessage: {
                  ...first.textMessage,
                  following: following.map(({ textMessage }) => textMessage),
              },
          }
}

function gatherResultSentences(
    node: AdventureResourceNode,
    operation: GatherOperation,
    [first, ...rest]: InventoryItemInstance[],
    complete: boolean
): [AuthoredPhrase, ...AuthoredPhrase[]] {
    if (!complete) {
        return [
            authoredPhrase(
                node.source === 'stone'
                    ? 'resource.stoneChipped'
                    : 'resource.treeNotched'
            ),
        ]
    }
    if (operation === 'cut_sapling') {
        return [authoredPhrase('resource.saplingCleared')]
    }
    if (first === undefined) {
        return [authoredPhrase('resource.barrenRock')]
    }
    return [gatheredItemNotice(first), ...rest.map(gatheredItemNotice)]
}

function gatheredItemNotice({
    itemId,
    quantity = 1,
}: InventoryItemInstance): AuthoredPhrase {
    const { text, textMessage } = authoredPhrase('resource.itemReceived', {
        item: ITEM_DEFINITIONS[itemId].name,
        quantity,
    })
    return {
        text,
        textMessage: {
            key: textMessage.key,
            params: { quantity },
            messageParams: { item: { key: `game.item.${itemId}` } },
        },
    }
}

export function genericGatherNotice(
    itemId: AdventureMaterial,
    material: string
): AuthoredPhrase {
    const notice = authoredPhrase('resource.gathered', { material })
    return {
        text: notice.text,
        textMessage: {
            key: notice.textMessage.key,
            messageParams: { material: { key: `game.item.${itemId}` } },
        },
    }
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
                  ...(node.treeLog === undefined
                      ? {}
                      : { logLength: node.treeLog.length }),
              },
          }
}

export function successfulGatherEvents(
    actor: GameCharacter,
    node: AdventureResourceNode,
    outputs: InventoryItemInstance[],
    notice: AuthoredPhrase,
    collisionBounds: AdventureResourceNode['collisionBounds']
): GameEventPayload[] {
    const events: GameEventPayload[] =
        outputs.length === 0
            ? [{ kind: 'notice', actorId: actor.id, ...notice }]
            : outputs.map((item) => ({
                  kind: 'resource_gather' as const,
                  actorId: actor.id,
                  itemId: item.itemId,
                  amount: item.quantity ?? 1,
                  ...notice,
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
