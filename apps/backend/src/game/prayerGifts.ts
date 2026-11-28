import {
    calculateResurrectionResources,
    type ConstellationId,
    type GameEventPayload,
    MASTERY_REWARDS,
    type PrayerActionId,
    type PrayerIntent,
    profileForPrayer,
    type ResurrectionParameters,
} from '@my-game-ratata/contracts'

import type { AbilityContext } from './abilityContext'
import {
    consumeHealingProvenance,
    type RoadPrayerCastState,
} from './abilityState'
import { ashSummoner } from './ashSkeletonState'
import type { GameCharacter } from './character'
import { restoreCharacter } from './characterRecovery'
import { effectiveMaxEnergy, effectiveMaxMana } from './effectiveResources'
import { recordMartyrRecovery, resetMartyrStreak } from './martyr'
import { prayerGiftTargets, prayerResourceMissing } from './prayerContext'
import {
    consumeResourceRecovery,
    practiceResourceMissing,
    restoreEnergy,
} from './resourcePractice'
import { characterResurrectionParameters } from './resurrection'
import { finishRoadPrayerRecovery } from './roadPrayerRecovery'
import { dustPrayerQuality, receivesDustKin } from './undeadTactics'
import { recordVitalityRecovery } from './vitalityPractice'

export function applyPrayerGifts(
    actor: GameCharacter,
    intent: PrayerIntent,
    context: AbilityContext,
    succeeds: boolean,
    quality: number,
    abilityId: PrayerActionId = 'pray',
    factors?: Record<ConstellationId, number>,
    resurrection?: ResurrectionParameters,
    road?: RoadPrayerCastState,
    secondaryTargetId?: string
) {
    const recipients =
        intent.mode === 'revive'
            ? context.characters.filter(
                  (target) => target.id === intent.targetId
              )
            : prayerGiftTargets(
                  actor,
                  intent,
                  context,
                  abilityId,
                  secondaryTargetId
              )
    const events: GameEventPayload[] = []
    let meaningful = false
    let meaningfulAllyHeal = false
    let experience = 0
    for (const target of recipients) {
        if (!succeeds) {
            continue
        }
        const gift = applyPrayerGift(
            actor,
            target,
            intent,
            context.now,
            quality,
            abilityId,
            target === actor ? factors : undefined,
            resurrection,
            context.random
        )
        events.push(...gift.events)
        meaningful ||= gift.meaningful
        if (gift.meaningful) {
            meaningfulAllyHeal ||= usefulAllyHealing(
                actor,
                target,
                gift.hpRecovery
            )
            experience +=
                intent.mode === 'revive'
                    ? MASTERY_REWARDS.resurrection
                    : profileForPrayer(abilityId).resource === 'hp'
                      ? MASTERY_REWARDS.healing
                      : MASTERY_REWARDS.resourceRecovery
        }
    }
    const recoveryExperience = finishRoadPrayerRecovery(
        road,
        actor,
        intent,
        context,
        succeeds,
        events.some((event) => event.kind === 'heal')
    )
    return {
        events,
        meaningful: meaningful || recoveryExperience > 0,
        meaningfulAllyHeal,
        experience: Math.max(experience, recoveryExperience),
    }
}

function usefulAllyHealing(
    actor: GameCharacter,
    target: GameCharacter,
    hpRecovery: boolean
): boolean {
    return target !== actor && hpRecovery
}

function meaningfulGiftAttempt(
    actor: GameCharacter,
    target: GameCharacter,
    intent: PrayerIntent,
    abilityId: PrayerActionId
): boolean {
    if (target.trainingTarget !== undefined) {
        return false
    }
    const missing =
        intent.mode === 'revive'
            ? target.maxHp
            : prayerResourceMissing(actor, target, abilityId)
    const resource = profileForPrayer(abilityId).resource
    return resource !== 'hp'
        ? practiceResourceMissing(target, resource, missing) >= 1
        : missing - Math.min(missing, target.abilities.untrainableHpDamage) > 0
}

export function applyPrayerGift(
    actor: GameCharacter,
    target: GameCharacter,
    intent: PrayerIntent,
    now: number,
    quality: number,
    abilityId: PrayerActionId = 'pray',
    factors?: Record<ConstellationId, number>,
    resurrection?: ResurrectionParameters,
    random: () => number = Math.random
) {
    if (intent.mode === 'revive') {
        return reviveGift(
            actor,
            target,
            intent,
            now,
            abilityId,
            factors,
            resurrection,
            random
        )
    }
    const profile = profileForPrayer(abilityId)
    const power =
        profile.resource === 'hp' ? 6 : profile.resource === 'energy' ? 15 : 12
    const missing = prayerResourceMissing(actor, target, abilityId)
    const giftQuality = dustPrayerQuality(actor, target, abilityId, quality)
    const amount = Math.min(missing, Math.round(power * giftQuality))
    if (amount <= 0) {
        return { events: [], meaningful: false, hpRecovery: false }
    }
    const lifeEvents: GameEventPayload[] = []
    let meaningful = prayerGiftTrains(target, abilityId)
    if (profile.resource === 'hp') {
        const useful = consumeHealingProvenance(target, amount, missing)
        meaningful = useful > 0 && meaningful
        target.hp += amount
        lifeEvents.push(
            ...recordVitalityRecovery(
                target,
                useful,
                now,
                target === actor,
                factors
            )
        )
    } else if (profile.resource === 'energy') {
        const recovery = restoreEnergy(target, amount, now, factors)
        meaningful = recovery.useful >= 1 && meaningful
        lifeEvents.push(...recovery.events)
    } else {
        meaningful =
            consumeResourceRecovery(
                target,
                profile.resource,
                amount,
                missing
            ) >= 1 && meaningful
        target[profile.resource] += amount
    }
    recordMartyrRecovery(target, actor.id)
    resetForUsefulGift(actor, target, abilityId, meaningful)
    return {
        meaningful,
        hpRecovery: profile.resource === 'hp',
        events: [
            ...lifeEvents,
            {
                kind: 'heal' as const,
                actorId: actor.id,
                targetId: target.id,
                amount,
                abilityId,
                text: profile.resource,
            },
        ],
    }
}

function prayerGiftTrains(
    target: GameCharacter,
    abilityId: PrayerActionId
): boolean {
    return (
        target.trainingTarget === undefined &&
        (abilityId !== 'pray_grave' || ashSummoner(target) === undefined)
    )
}

function reviveGift(
    actor: GameCharacter,
    target: GameCharacter,
    intent: PrayerIntent,
    now: number,
    abilityId: PrayerActionId,
    factors?: Record<ConstellationId, number>,
    resurrection?: ResurrectionParameters,
    random: () => number = Math.random
) {
    if (target.alive) {
        return { meaningful: false, hpRecovery: false, events: [] }
    }
    const meaningful = meaningfulGiftAttempt(actor, target, intent, abilityId)
    const beforeHp = target.hp
    const untrainable = Math.min(
        target.abilities.untrainableHpDamage,
        target.maxHp - beforeHp
    )
    const parameters =
        resurrection ?? characterResurrectionParameters(actor, abilityId, now)
    const angelic =
        parameters.angelicChance > 0 && random() < parameters.angelicChance
    const resources = calculateResurrectionResources(
        parameters,
        {
            hp: target.maxHp,
            mana: effectiveMaxMana(target),
            energy: effectiveMaxEnergy(target),
        },
        angelic
    )
    if (receivesDustKin(actor, target, abilityId)) {
        resources.hp = Math.max(resources.hp, Math.ceil(target.maxHp * 0.65))
    }
    restoreCharacter(target, now, false, resources)
    if (meaningful) {
        resetMartyrStreak(actor)
    }
    const lifeEvents = recordVitalityRecovery(
        target,
        target.hp -
            beforeHp -
            (untrainable - target.abilities.untrainableHpDamage),
        now,
        target === actor,
        factors
    )
    recordMartyrRecovery(target, actor.id)
    return {
        meaningful,
        hpRecovery: target.hp > beforeHp,
        events: [
            ...lifeEvents,
            {
                actorId: actor.id,
                targetId: target.id,
                kind: 'revive' as const,
                abilityId,
            },
        ],
    }
}

function resetForUsefulGift(
    actor: GameCharacter,
    target: GameCharacter,
    abilityId: PrayerActionId,
    meaningful: boolean
): void {
    if (meaningful && (target !== actor || abilityId !== 'pray')) {
        resetMartyrStreak(actor)
    }
}
