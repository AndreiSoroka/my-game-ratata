import { type GameEventPayload, isMotherPrayer, isPrayerAction } from '@my-game-ratata/contracts'

import type { EffectCue } from './combatEffectPlan'
import { deityColors } from './prayerGraphics'

export function isHolyMotherPrayer({ abilityId, damageKind }: GameEventPayload): boolean {
    return damageKind === 'holy' && isPrayerAction(abilityId) && isMotherPrayer(abilityId)
}

export function holyPrayerImpact(event: GameEventPayload): EffectCue[] {
    const { targetId, amount } = event
    // The projected event can hide the caster and amount independently of a visible target.
    if (
        event.kind !== 'damage' ||
        !isHolyMotherPrayer(event) ||
        targetId === undefined ||
        (amount !== undefined && (!Number.isFinite(amount) || amount <= 0))
    )
        return []
    return [
        {
            kind: 'holy_impact',
            fromId: targetId,
            targetId,
            deity: 'hearth',
            color: deityColors.hearth,
            duration: 220,
            count: 0,
        },
    ]
}
