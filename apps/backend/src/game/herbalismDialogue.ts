import { randomUUID } from 'node:crypto'

import {
    type AdventureDialogue,
    authoredMessage,
    authoredRussian,
    type AuthoredTextKey,
    HERBALIST_MERCHANT_ID,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import { canLearnHerbalism, learnHerbalism } from './herbalism'
import { compactHerbInventory } from './inventory'
import { setAuthoredNotice, setNotice } from './notices'

const lessonDurationMs = 30_000
const choicePrefix = 'herbalism-lesson:'

interface LessonOffer {
    actor: GameCharacter
    actorDeath: number
    teacher: GameCharacter
    teacherDeath: number
    locationId: string
    expiresAt: number
    acceptId: string
    declineId: string
}

// Replacing or closing the dialogue revokes its offer.
const lessonOffers = new WeakMap<AdventureDialogue, LessonOffer>()

export function herbalismOffer(
    dialogue: AdventureDialogue | null
): LessonOffer | undefined {
    return dialogue === null ? undefined : lessonOffers.get(dialogue)
}

export function closeHerbalismLesson(state: PlayerAdventure): void {
    if (herbalismOffer(state.dialogue) !== undefined) {
        state.dialogue = null
    }
}

export function isHerbalismChoice(choiceId: string): boolean {
    return choiceId.startsWith(choicePrefix)
}

export function openHerbalismLesson(
    actor: GameCharacter,
    teacher: GameCharacter,
    state: PlayerAdventure,
    now: number
): boolean {
    if (teacher.id !== HERBALIST_MERCHANT_ID || !canLearnHerbalism(actor)) {
        return false
    }
    const offerId = `${choicePrefix}${randomUUID()}`
    const acceptId = `${offerId}:yes`
    const declineId = `${offerId}:no`
    const dialogue: AdventureDialogue = {
        kind: 'herb_lesson',
        npcId: teacher.id,
        npcName: teacher.nickname,
        title: authoredRussian('dialogue.herbalismLesson'),
        titleMessage: authoredMessage('dialogue.herbalismLesson'),
        text: authoredRussian('dialogue.herbalismReady'),
        textMessage: authoredMessage('dialogue.herbalismReady'),
        canTrade: false,
        choices: [
            lessonChoice(acceptId, 'dialogue.herbalismYes'),
            lessonChoice(declineId, 'dialogue.herbalismNo'),
        ],
    }
    lessonOffers.set(dialogue, {
        actor,
        actorDeath: actor.deathSequence,
        teacher,
        teacherDeath: teacher.deathSequence,
        locationId: actor.locationId,
        expiresAt: now + lessonDurationMs,
        acceptId,
        declineId,
    })
    state.dialogue = dialogue
    return true
}

export function currentHerbalismOffer(
    offer: LessonOffer,
    actor: GameCharacter,
    teacher: GameCharacter | undefined,
    now: number
): boolean {
    return (
        now < offer.expiresAt &&
        actor === offer.actor &&
        teacher === offer.teacher &&
        actor.deathSequence === offer.actorDeath &&
        teacher.deathSequence === offer.teacherDeath &&
        actor.locationId === offer.locationId &&
        teacher.locationId === offer.locationId
    )
}

export function chooseHerbalismLesson(
    actor: GameCharacter,
    teacher: GameCharacter | undefined,
    state: PlayerAdventure,
    choiceId: string,
    now: number
): void {
    const offer = herbalismOffer(state.dialogue)
    if (
        offer === undefined ||
        (choiceId !== offer.acceptId && choiceId !== offer.declineId)
    ) {
        setAuthoredNotice(state, 'notice.dialogueChoiceUnavailable')
        return
    }
    state.dialogue = null
    if (!currentHerbalismOffer(offer, actor, teacher, now)) {
        setAuthoredNotice(state, 'notice.conversationInterrupted')
    } else if (choiceId === offer.declineId) {
        setNotice(state, null)
    } else if (learnHerbalism(actor)) {
        compactHerbInventory(actor.inventory)
        setAuthoredNotice(state, 'notice.herbalismLearned')
    } else {
        setAuthoredNotice(state, 'notice.herbalismSamples')
    }
}

function lessonChoice(id: string, key: AuthoredTextKey) {
    return {
        id,
        label: authoredRussian(key),
        labelMessage: authoredMessage(key),
    }
}
