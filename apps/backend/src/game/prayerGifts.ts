import {
    calculateResurrectionResources,
    type ConstellationId,
    type GameEventPayload,
    type PrayerActionId,
    type PrayerIntent,
    profileForPrayer,
    type ResurrectionParameters,
} from '@my-game-ratata/contracts'

import { consumeHealingProvenance } from './abilityState'
import { buyAshHealing } from './ashHealing'
import { ashSummoner } from './ashSkeletonState'
import type { GameCharacter } from './character'
import { restoreCharacter } from './characterRecovery'
import { effectiveMaxEnergy, effectiveMaxMana } from './effectiveResources'
import { recordMartyrRecovery, resetMartyrStreak } from './martyr'
import { prayerResourceMissing } from './prayerContext'
import {
    consumeResourceRecovery,
    practiceResourceMissing,
    restoreEnergy,
} from './resourcePractice'
import { characterResurrectionParameters } from './resurrection'
import { dustPrayerQuality, receivesDustKin } from './undeadTactics'
import { recordVitalityRecovery } from './vitalityPractice'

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
    random: () => number = Math.random,
    ashTransferRatio?: number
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
    const { resource } = profileForPrayer(abilityId)
    const missing = prayerResourceMissing(actor, target, abilityId)
    const amount = restorationAmount(
        actor,
        target,
        abilityId,
        quality,
        missing,
        ashTransferRatio
    )
    if (amount <= 0) {
        return { events: [], meaningful: false, hpRecovery: false }
    }
    const lifeEvents: GameEventPayload[] = []
    let meaningful = prayerGiftTrains(target, abilityId)
    if (resource === 'hp') {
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
    } else if (resource === 'energy') {
        const recovery = restoreEnergy(target, amount, now, factors)
        meaningful = recovery.useful >= 1 && meaningful
        lifeEvents.push(...recovery.events)
    } else {
        meaningful =
            consumeResourceRecovery(target, resource, amount, missing) >= 1 &&
            meaningful
        target[resource] += amount
    }
    recordMartyrRecovery(target, actor.id)
    resetForUsefulGift(actor, target, abilityId, meaningful)
    return {
        meaningful,
        hpRecovery: resource === 'hp',
        events: [
            ...lifeEvents,
            {
                kind: 'heal' as const,
                actorId: actor.id,
                targetId: target.id,
                amount,
                abilityId,
                text: resource,
            },
        ],
    }
}

function restorationAmount(
    actor: GameCharacter,
    target: GameCharacter,
    abilityId: PrayerActionId,
    quality: number,
    missing: number,
    ashTransferRatio?: number
): number {
    const giftQuality = dustPrayerQuality(
        actor,
        target,
        abilityId,
        ashTransferRatio ?? quality
    )
    if (ashTransferRatio !== undefined) {
        return buyAshHealing(actor, missing, giftQuality)
    }
    const { resource } = profileForPrayer(abilityId)
    const power = resource === 'hp' ? 6 : resource === 'energy' ? 15 : 12
    return Math.min(missing, Math.round(power * giftQuality))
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
