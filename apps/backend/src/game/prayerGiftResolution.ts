import {
    ashHealingTransfersHp,
    type ConstellationId,
    type GameEventPayload,
    MASTERY_REWARDS,
    type PrayerActionId,
    type PrayerIntent,
    profileForPrayer,
    type ResurrectionParameters,
} from '@my-game-ratata/contracts'

import type { AbilityContext } from './abilityContext'
import type { RoadPrayerCastState } from './abilityState'
import { ashHealingRatio } from './ashHealing'
import type { GameCharacter } from './character'
import { ashParameters, constellationModifiers } from './constellationModifiers'
import { prayerGiftTargets } from './prayerContext'
import { applyPrayerGift } from './prayerGifts'
import { finishRoadPrayerRecovery } from './roadPrayerRecovery'

interface GiftOutcome {
    succeeds: boolean
    quality: number
    roll: number
}

interface AnsweredGift {
    target: GameCharacter
    transferRatio?: number
}

export function applyPrayerGifts(
    actor: GameCharacter,
    intent: PrayerIntent,
    context: AbilityContext,
    outcome: GiftOutcome,
    abilityId: PrayerActionId,
    factors: Record<ConstellationId, number>,
    resurrection?: ResurrectionParameters,
    road?: RoadPrayerCastState,
    secondaryTargetId?: string
) {
    const gifts = answeredGifts(
        actor,
        intent,
        context,
        outcome,
        abilityId,
        secondaryTargetId
    )
    const events: GameEventPayload[] = []
    let usefulGifts = 0
    let meaningfulAllyHeal = false
    const quality = outcome.quality * giftPower(actor, abilityId)
    for (const { target, transferRatio } of gifts) {
        const gift = applyPrayerGift(
            actor,
            target,
            intent,
            context.now,
            quality,
            abilityId,
            target === actor ? factors : undefined,
            resurrection,
            context.random,
            transferRatio
        )
        events.push(...gift.events)
        if (gift.meaningful) {
            usefulGifts += 1
            meaningfulAllyHeal ||= target !== actor && gift.hpRecovery
        }
    }
    const recoveryExperience = finishRoadPrayerRecovery(
        road,
        actor,
        intent,
        context,
        outcome.succeeds,
        events.some((event) => event.kind === 'heal')
    )
    return {
        events,
        meaningful: usefulGifts > 0 || recoveryExperience > 0,
        meaningfulAllyHeal,
        experience: Math.max(
            usefulGifts * giftExperience(intent, abilityId),
            recoveryExperience
        ),
    }
}

function answeredGifts(
    actor: GameCharacter,
    intent: PrayerIntent,
    context: AbilityContext,
    outcome: GiftOutcome,
    abilityId: PrayerActionId,
    secondaryTargetId?: string
): AnsweredGift[] {
    const recipients =
        intent.mode === 'revive'
            ? context.characters.filter(({ id }) => id === intent.targetId)
            : prayerGiftTargets(
                  actor,
                  intent,
                  context,
                  abilityId,
                  secondaryTargetId
              )
    if (abilityId !== 'pray_grave' || intent.mode !== 'restore') {
        return outcome.succeeds ? recipients.map((target) => ({ target })) : []
    }
    const transferRatio = ashHealingRatio(actor, outcome.roll)
    recipients.sort(
        (a, b) =>
            Number(b.id === intent.targetId) - Number(a.id === intent.targetId)
    )
    return recipients.flatMap((target): AnsweredGift[] => {
        if (ashHealingTransfersHp(actor, target)) {
            return transferRatio === undefined
                ? []
                : [{ target, transferRatio }]
        }
        return outcome.succeeds ? [{ target }] : []
    })
}

function giftPower(actor: GameCharacter, abilityId: PrayerActionId): number {
    if (abilityId === 'pray') {
        return constellationModifiers(actor).prayerGiftMultiplier
    }
    return abilityId === 'pray_grave' ? ashParameters(actor).healPower : 1
}

function giftExperience(
    intent: PrayerIntent,
    abilityId: PrayerActionId
): number {
    if (intent.mode === 'revive') {
        return MASTERY_REWARDS.resurrection
    }
    return profileForPrayer(abilityId).resource === 'hp'
        ? MASTERY_REWARDS.healing
        : MASTERY_REWARDS.resourceRecovery
}
