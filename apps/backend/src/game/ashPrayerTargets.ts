import {
    ASH_RULES,
    ashHealingTransfersHp,
    type PrayerActionId,
    type PrayerIntent,
    prayerManaCost,
    type PrayerPreview,
} from '@my-game-ratata/contracts'

import type { AbilityContext } from './abilityContext'
import { ashHealNeedsHp } from './ashHealing'
import type { GameCharacter } from './character'
import { ashParameters } from './constellationModifiers'
import { distance } from './math'
import { validPrayerIntent } from './prayerContext'

export function secondaryAshPrayerTarget(
    actor: GameCharacter,
    intent: PrayerIntent,
    context: AbilityContext,
    pinnedId?: string
): GameCharacter | undefined {
    if (intent.mode !== 'restore' || !ashParameters(actor).healSecond) {
        return undefined
    }
    return [...new Set(context.characters)]
        .filter(
            (target) =>
                target.id !== intent.targetId &&
                (pinnedId === undefined || target.id === pinnedId) &&
                !ashHealNeedsHp(actor, target, 'pray_grave') &&
                validPrayerIntent(
                    actor,
                    { mode: 'restore', targetId: target.id },
                    context,
                    'pray_grave'
                )
        )
        .sort((a, b) => {
            const difference =
                distance(actor.position, a.position) -
                distance(actor.position, b.position)
            return difference === 0 ? a.id.localeCompare(b.id) : difference
        })[0]
}

export function planAshSecondaryHeal(
    actor: GameCharacter,
    intent: PrayerIntent,
    context: AbilityContext,
    action: PrayerActionId,
    baseCost: number
): string | undefined {
    return action === 'pray_grave' &&
        actor.mana >= baseCost + ASH_RULES.extraHealMana
        ? secondaryAshPrayerTarget(actor, intent, context)?.id
        : undefined
}

export function previewPrayerGiftCost(
    actor: GameCharacter,
    intent: PrayerIntent,
    context: AbilityContext,
    abilityId: PrayerActionId
): Pick<PrayerPreview, 'manaCost' | 'targetCount' | 'spendsCasterHp'> {
    const baseCost = prayerManaCost(intent.mode, abilityId)
    if (abilityId !== 'pray_grave' || intent.mode === 'devotion') {
        return { manaCost: baseCost }
    }
    const secondaryId = planAshSecondaryHeal(
        actor,
        intent,
        context,
        abilityId,
        baseCost
    )
    const spendsCasterHp =
        intent.mode === 'restore' &&
        context.characters.some(
            (target) =>
                (target.id === intent.targetId || target.id === secondaryId) &&
                ashHealingTransfersHp(actor, target)
        )
    return {
        manaCost:
            baseCost +
            (secondaryId === undefined ? 0 : ASH_RULES.extraHealMana),
        targetCount: secondaryId === undefined ? 1 : 2,
        ...(spendsCasterHp ? { spendsCasterHp } : {}),
    }
}
