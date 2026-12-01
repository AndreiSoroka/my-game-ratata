import {
    type AbilityClientMessage,
    type AbilityId,
    type CharacterAutoAction,
    type CharacterControlCommand,
    isAttackAbility,
    type WorldCombatTarget,
} from '@my-game-ratata/contracts'

import { parseAbilityCommand } from './abilityCommands'
import { isAshRiteMessage } from './ashRiteCommands'
import {
    parseCombatReference,
    parseWorldCombatTarget,
} from './combatTargetParsing'
import { parseGatherAction, parsePlantAction } from './forestCommands'
import { validAbilityTargetId } from './prayerIntentParsing'
export function parseControlCommand(
    record: Record<string, unknown>
): CharacterControlCommand | undefined {
    if (record['type'] === 'auto_action') {
        if (record['action'] === null) {
            return { type: 'auto_action', action: null }
        }
        const action = parseAutoAction(record['action'])
        return action === undefined
            ? undefined
            : { type: 'auto_action', action }
    }
    if (record['type'] === 'cancel_control') {
        return { type: 'cancel_control' }
    }
    if (record['type'] === 'weak_auto_attack') {
        return Object.keys(record).length === 1
            ? { type: 'weak_auto_attack' }
            : undefined
    }
    if (record['type'] === 'set_prayer_focus') {
        return parsePrayerFocus(record)
    }
    return parseTargetControl(record['type'], record['targetId'])
}
function parsePrayerFocus(
    record: Record<string, unknown>
): CharacterControlCommand | undefined {
    const targetId = record['targetId']
    if (record['target'] !== undefined) {
        const target = parseWorldCombatTarget(record['target'])
        return target !== undefined && targetId === undefined
            ? { type: 'set_prayer_focus', target }
            : undefined
    }
    return targetId === null || validAbilityTargetId(targetId)
        ? { type: 'set_prayer_focus', targetId }
        : undefined
}
function parseTargetControl(
    type: unknown,
    targetId: unknown
): CharacterControlCommand | undefined {
    if (type !== 'follow' && type !== 'auto_attack') {
        return undefined
    }
    return targetId === null ||
        (typeof targetId === 'string' &&
            targetId.length > 0 &&
            targetId.length <= 100)
        ? { type, targetId }
        : undefined
}
export function parseAutoAction(
    value: unknown
): CharacterAutoAction | undefined {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return undefined
    }
    const record = value as Record<string, unknown>
    if ('once' in record) {
        return parseSingleAction(record)
    }
    if (record['kind'] === 'gather') {
        return parseGatherAction(record)
    }
    if (record['kind'] === 'plant_tree') {
        return parsePlantAction(record['position'])
    }
    if (record['kind'] === 'attack') {
        const reference = parseCombatReference(record)
        return reference !== undefined &&
            (reference.targetId !== undefined || reference.target !== undefined)
            ? { kind: 'attack', ...reference }
            : undefined
    }
    return parseAutomaticAbility(record)
}
function parseSingleAction(
    record: Record<string, unknown>
): CharacterAutoAction | undefined {
    if (record['once'] !== true) {
        return undefined
    }
    return record['kind'] === 'ability'
        ? parseAutomaticAbility(record, true)
        : parseSingleAttack(record)
}
function parseSingleAttack(
    record: Record<string, unknown>
): CharacterAutoAction | undefined {
    if (record['kind'] !== 'attack') {
        return undefined
    }
    const reference = parseCombatReference(record)
    if (reference?.target !== undefined) {
        return { kind: 'attack', target: reference.target, once: true }
    }
    if (reference?.targetId !== undefined) {
        return { kind: 'attack', targetId: reference.targetId, once: true }
    }
    return undefined
}
function parseAutomaticAbility(
    record: Record<string, unknown>,
    once = false
): CharacterAutoAction | undefined {
    const message = parseAbilityCommand({
        type: 'use_ability',
        abilityId: automaticAbilityId(record),
        targetId: record['targetId'],
        target: record['target'],
        intent: record['intent'],
        targeting: record['targeting'],
    })
    if (message?.type !== 'use_ability') {
        return undefined
    }
    if (record['kind'] === 'prayer') {
        return parseAutomaticPrayer(message, record['abilityId'])
    }
    if (
        record['kind'] !== 'ability' ||
        'intent' in message ||
        'targeting' in message ||
        isAshRiteMessage(message)
    ) {
        return undefined
    }
    if (once) {
        return parseSingleAbility(
            message.abilityId,
            message.targetId,
            message.target
        )
    }
    return {
        kind: 'ability',
        abilityId: message.abilityId,
        ...(message.targetId === undefined
            ? {}
            : { targetId: message.targetId }),
        ...(message.target === undefined ? {} : { target: message.target }),
    }
}

function parseSingleAbility(
    abilityId: AbilityId,
    targetId: string | undefined,
    target: WorldCombatTarget | undefined
): CharacterAutoAction | undefined {
    if (!isAttackAbility(abilityId)) {
        return undefined
    }
    if (targetId !== undefined) {
        return { kind: 'ability', abilityId, targetId, once: true }
    }
    return target !== undefined && abilityId !== 'sniper_shot'
        ? { kind: 'ability', abilityId, target, once: true }
        : undefined
}

function parseAutomaticPrayer(
    message: Extract<AbilityClientMessage, { type: 'use_ability' }>,
    abilityId: unknown
): CharacterAutoAction | undefined {
    if ('targeting' in message) {
        return {
            kind: 'prayer',
            abilityId: message.abilityId,
            targeting: message.targeting,
        }
    }
    return 'intent' in message
        ? {
              kind: 'prayer',
              ...(abilityId === undefined
                  ? {}
                  : { abilityId: message.abilityId }),
              intent: message.intent,
          }
        : undefined
}

function automaticAbilityId(record: Record<string, unknown>): unknown {
    return record['kind'] === 'prayer' && record['abilityId'] === undefined
        ? 'pray'
        : record['abilityId']
}
