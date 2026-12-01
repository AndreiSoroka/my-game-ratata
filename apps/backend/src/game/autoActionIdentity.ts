import type { CombatAction } from './autoActionRules'

export function sameCombatAction(
    current: CombatAction,
    next: CombatAction
): boolean {
    switch (current.kind) {
        case 'attack':
            return (
                next.kind === 'attack' &&
                current.once === next.once &&
                sameActionTarget(current, next)
            )
        case 'ability':
            return (
                next.kind === 'ability' &&
                current.abilityId === next.abilityId &&
                current.once === next.once &&
                sameActionTarget(current, next)
            )
        case 'prayer':
            return next.kind === 'prayer' && samePrayerAction(current, next)
    }
}

type PrayerAction = Extract<CombatAction, { kind: 'prayer' }>
function samePrayerAction(current: PrayerAction, next: PrayerAction): boolean {
    if ((current.abilityId ?? 'pray') !== (next.abilityId ?? 'pray')) {
        return false
    }
    if ('targeting' in current) {
        return (
            'targeting' in next &&
            current.targeting.preferredTargetId ===
                next.targeting.preferredTargetId &&
            current.targeting.preferredGrave?.id ===
                next.targeting.preferredGrave?.id
        )
    }
    return (
        'intent' in next &&
        current.intent.mode === next.intent.mode &&
        sameActionTarget(current.intent, next.intent)
    )
}

type ActionTarget = Pick<
    Extract<CombatAction, { kind: 'ability' }>,
    'targetId' | 'target'
>
function sameActionTarget(current: ActionTarget, next: ActionTarget): boolean {
    return (
        current.targetId === next.targetId &&
        current.target?.kind === next.target?.kind &&
        current.target?.id === next.target?.id
    )
}
