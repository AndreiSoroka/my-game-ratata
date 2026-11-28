import { HERBALIST_MERCHANT_ID } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { canLearnHerbalism } from './herbalism'
import { herbalismOffer } from './herbalismDialogue'
import type { GameRoom } from './room'
import type { NpcHeardSpeech } from './roomNpcConversations'

export function canOfferHerbalismInConversation(
    room: GameRoom,
    teacher: GameCharacter,
    event: NpcHeardSpeech | undefined,
    now: number
): boolean {
    if (
        teacher.id !== HERBALIST_MERCHANT_ID ||
        event?.conversationId === undefined ||
        event.system === true ||
        event.ambiguous === true ||
        event.nearby === 'broadcast'
    ) {
        return false
    }
    const actor = room.getCharacter(event.senderId)
    return (
        actor !== undefined &&
        herbalismAvailable(room, teacher, actor) &&
        room.social.npcSpeech.turns.available(teacher, event, now)
    )
}

export function offerHerbalismInConversation(
    room: GameRoom,
    teacher: GameCharacter,
    actor: GameCharacter,
    now: number
): void {
    if (!herbalismAvailable(room, teacher, actor)) {
        return
    }
    const result = room
        .adventureForWorkers()
        .interactResult(
            actor,
            teacher.id,
            room.charactersFor(actor),
            room.navigationFor(actor),
            now,
            'herbalism'
        )
    if (result.accepted) {
        room.social.merchantVisits.cancelFor(actor.id)
        room.scenarios.pause(actor)
        room.social.npcSpeech.turns.close(actor.id)
        room.publishEvents(result.events)
    }
}

function herbalismAvailable(
    room: GameRoom,
    teacher: GameCharacter,
    actor: GameCharacter
): boolean {
    if (
        !actor.connected ||
        room.social.exchanges.isBusy(actor.id) ||
        !canLearnHerbalism(actor)
    ) {
        return false
    }
    const dialogue = room.adventureForWorkers().walletFor(actor.id).dialogue
    return (
        dialogue === null ||
        (dialogue.npcId === teacher.id &&
            dialogue.initialView === undefined &&
            herbalismOffer(dialogue) === undefined)
    )
}
