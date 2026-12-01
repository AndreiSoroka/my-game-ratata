import {
    type CharacterAutoAction,
    type CharacterSnapshot,
    type ClientMessage,
    isMotherPrayer,
    type PrayerActionId,
    type PrayerTargeting,
} from '@my-game-ratata/contracts'

import { relation } from '../../../game/ui/combatTargeting'
import type { HotbarProps } from './hotbarActions'

type AutoPrayer = Extract<CharacterAutoAction, { kind: 'prayer' }>

export function canRequestHotbarPrayer(
    player: CharacterSnapshot,
    abilityId: PrayerActionId
): boolean {
    const abilities = player.abilities
    return abilities?.casting === null && (abilities.cooldowns[abilityId] ?? 0) <= 0
}

export function hotbarPrayerTargeting(
    abilityId: PrayerActionId,
    { player, characters, prayerFocusId, prayerFocusGrave }: HotbarProps
): PrayerTargeting {
    if (prayerFocusGrave !== undefined && isMotherPrayer(abilityId)) {
        return { mode: 'triage', preferredGrave: { ...prayerFocusGrave } }
    }
    const target = characters.find(({ id }) => id === prayerFocusId)
    return prayerFocusId === undefined ||
        (abilityId !== 'pray_grave' && target && relation(target, player) === 'hostile')
        ? { mode: 'triage' }
        : { mode: 'triage', preferredTargetId: prayerFocusId }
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
