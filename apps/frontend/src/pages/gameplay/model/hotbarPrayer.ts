import {
    type AbilityId,
    type CharacterAutoAction,
    type ClientMessage,
    isMotherPrayer,
    isPrayerAction,
    type PrayerActionId,
    type PrayerPreview,
    type PrayerTargeting,
} from '@my-game-ratata/contracts'

import type { HotbarProps } from './hotbarActions'

type AutoPrayer = Extract<CharacterAutoAction, { kind: 'prayer' }>

export function usesPrayerTriage(abilityId: AbilityId, props: HotbarProps): boolean {
    return isPrayerAction(abilityId) && isMotherPrayer(abilityId) && props.grave === undefined
}

export function prayerTriageTargeting(preferredTargetId?: string): PrayerTargeting {
    return {
        mode: 'triage',
        ...(preferredTargetId === undefined ? {} : { preferredTargetId }),
    }
}

export function hotbarPrayerAction(
    abilityId: PrayerActionId,
    { grave, prayerFocusId }: HotbarProps,
    intent: PrayerPreview['intent']
): AutoPrayer | undefined {
    if (isMotherPrayer(abilityId) && !grave)
        return { kind: 'prayer', abilityId, targeting: prayerTriageTargeting(prayerFocusId) }
    return intent ? { kind: 'prayer', abilityId, intent } : undefined
}

export function hotbarPrayerCommand(action: AutoPrayer): ClientMessage {
    return 'targeting' in action
        ? { type: 'use_ability', abilityId: action.abilityId, targeting: action.targeting }
        : { type: 'use_ability', abilityId: action.abilityId ?? 'pray', intent: action.intent }
}

export function isTriagePrayer(
    action: CharacterAutoAction | undefined
): action is Extract<AutoPrayer, { targeting: PrayerTargeting }> {
    return action?.kind === 'prayer' && 'targeting' in action
}
