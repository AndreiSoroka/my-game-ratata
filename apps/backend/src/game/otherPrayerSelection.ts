import {
    chooseOtherPrayerPriority,
    type PrayerActionId,
    type PrayerIntent,
} from '@my-game-ratata/contracts'

import type { AbilityContext } from './abilityContext'
import { ashHealNeedsHp } from './ashHealing'
import type { GameCharacter } from './character'
import { distance } from './math'
import {
    prayerHarmTargets,
    prayerResourceMissing,
    validPrayerIntent,
} from './prayerContext'

export function resolveOtherPrayer(
    actor: GameCharacter,
    context: AbilityContext,
    abilityId: PrayerActionId,
    preferredTargetId: string | undefined,
    { canHarm, automatic }: { canHarm: boolean; automatic: boolean }
): PrayerIntent {
    const ordered = context.characters
        .filter(
            (target) =>
                target.id !== actor.id && target.trainingTarget === undefined
        )
        .sort((a, b) => {
            const delta =
                distance(actor.position, a.position) -
                distance(actor.position, b.position)
            return delta === 0 ? a.id.localeCompare(b.id) : delta
        })
    const threats = new Set(
        canHarm ? prayerHarmTargets(actor, context, abilityId) : []
    )
    const intent = chooseOtherPrayerPriority(
        ordered,
        actor,
        preferredTargetId,
        (target, mode, preferred) => {
            if (mode === 'harm' && !threats.has(target)) {
                return false
            }
            if (
                mode === 'restore' &&
                ashHealNeedsHp(actor, target, abilityId)
            ) {
                return false
            }
            if (
                mode === 'restore' &&
                abilityId === 'pray_road' &&
                !preferred &&
                target !== actor &&
                prayerResourceMissing(actor, target, abilityId) < 1
            ) {
                return false
            }
            return validPrayerIntent(
                actor,
                { mode, targetId: target.id },
                context,
                abilityId
            )
        }
    )
    if (automatic || intent.mode !== 'devotion' || abilityId !== 'pray_grave') {
        return intent
    }
    // Let an explicit, otherwise eligible request report the HP refusal.
    const preferred = ordered.find(({ id }) => id === preferredTargetId)
    if (
        preferred === undefined ||
        !ashHealNeedsHp(actor, preferred, abilityId)
    ) {
        return intent
    }
    const restore = { mode: 'restore', targetId: preferred.id } as const
    return validPrayerIntent(actor, restore, context, abilityId)
        ? restore
        : intent
}
