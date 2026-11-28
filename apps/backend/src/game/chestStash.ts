import type { GameEventPayload } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { chestRefusalNotice, transferToChest } from './chestInteraction'
import { resetMartyrStreak } from './martyr'
import { parkCart } from './worldCart'
import type { WorldChest } from './worldChest'

export function stashChestItem(
    actor: GameCharacter,
    chest: WorldChest,
    instanceId: string,
    quantity?: number
): GameEventPayload[] {
    if (chest.kind === 'corpse') {
        return chestRefusalNotice(actor.id, 'В тело нельзя складывать вещи.')
    }
    const item = transferToChest(actor, chest, instanceId, quantity)
    if (item === undefined || item === 'full') {
        return chestRefusalNotice(
            actor.id,
            item === 'full'
                ? chest.kind === 'cart'
                    ? 'В тележке нет места.'
                    : 'В сундуке нет места.'
                : 'Предмета больше нет в сумке.'
        )
    }
    parkCart(actor)
    resetMartyrStreak(actor)
    return [
        {
            actorId: actor.id,
            chestId: chest.id,
            itemId: item.itemId,
            audienceIds: [actor.id],
            kind: 'item_stash',
        },
    ]
}
