import {
    type AbilityClientMessage,
    type AbilityId,
    abilityIds,
    type AshRiteId,
    isAshRiteId,
    isMotherPrayer,
    isPrayerAction,
    type LearnAbilityId,
    type PrayerActionId,
    type PrayerTargeting,
} from '@my-game-ratata/contracts'

import { parseAshRite } from './ashRiteCommands'
import { parseCombatReference } from './combatTargetParsing'
import { isUtilitySpell } from './magicAbilities'
import {
    parsePrayerIntent,
    validAbilityTargetId as validId,
} from './prayerIntentParsing'

export function parseAbilityCommand(
    record: Record<string, unknown>
): AbilityClientMessage | undefined {
    const type = record['type']
    if (type === 'cancel_prayer' || type === 'cancel_magic') {
        return Object.keys(record).length === 1 ? { type } : undefined
    }
    const id = record['abilityId']
    if (typeof id !== 'string' || !abilityIds.includes(id as AbilityId)) {
        return undefined
    }
    if (type === 'learn_ability') {
        return parseLearnAbility(id, record['targetId'])
    }
    return type === 'use_ability'
        ? parseUseAbility(record, id as AbilityId)
        : undefined
}

function parseUseAbility(
    record: Record<string, unknown>,
    id: AbilityId
): AbilityClientMessage | undefined {
    if (record['targeting'] !== undefined) {
        return isPrayerAction(id) ? parseTargetedPrayer(record, id) : undefined
    }
    if (isPrayerAction(id)) {
        const intent = parsePrayerIntent(record['intent'])
        return intent === undefined
            ? undefined
            : { type: 'use_ability', abilityId: id, intent }
    }
    if (isAshRiteId(id)) {
        return parseAshRite(id, record)
    }
    return parseSpellReference(id, record)
}

function parseTargetedPrayer(
    record: Record<string, unknown>,
    abilityId: PrayerActionId
): AbilityClientMessage | undefined {
    const value = record['targeting']
    if (
        value === null ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        record['intent'] !== undefined ||
        record['targetId'] !== undefined ||
        record['target'] !== undefined
    ) {
        return undefined
    }
    const targeting = value as Record<string, unknown>
    if (targeting['mode'] !== 'triage') {
        return undefined
    }
    const preference = parsePrayerPreference(targeting)
    if (
        preference === undefined ||
        (preference.preferredGrave !== undefined && !isMotherPrayer(abilityId))
    ) {
        return undefined
    }
    return { type: 'use_ability', abilityId, targeting: preference }
}

function parsePrayerPreference(
    targeting: Record<string, unknown>
): PrayerTargeting | undefined {
    const preference = parseCombatReference({
        targetId: targeting['preferredTargetId'],
        target: targeting['preferredGrave'],
    })
    if (preference === undefined) {
        return undefined
    }
    if (preference.target !== undefined) {
        return { mode: 'triage', preferredGrave: preference.target }
    }
    return preference.targetId !== undefined
        ? { mode: 'triage', preferredTargetId: preference.targetId }
        : { mode: 'triage' }
}

function parseLearnAbility(
    id: string,
    targetId: unknown
): AbilityClientMessage | undefined {
    const learnable: readonly string[] = [
        'pray',
        'pray_road',
        'pray_lantern',
        'pray_grave',
        'spark',
        'barrier',
        'shot',
    ]
    return learnable.includes(id) && validId(targetId)
        ? { type: 'learn_ability', abilityId: id as LearnAbilityId, targetId }
        : undefined
}

function parseSpellReference(
    id: Exclude<AbilityId, PrayerActionId | AshRiteId>,
    record: Record<string, unknown>
): AbilityClientMessage | undefined {
    const reference = parseCombatReference(record)
    if (
        reference === undefined ||
        (isUtilitySpell(id) && Object.keys(reference).length > 0) ||
        (id === 'sniper_shot' && reference.target !== undefined)
    ) {
        return undefined
    }
    return {
        type: 'use_ability',
        abilityId: id,
        ...reference,
    }
}
