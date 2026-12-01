import type {
    CharacterAutoAction,
    CharacterSnapshot,
    GameEventPayload,
} from '@my-game-ratata/contracts'

type CombatAction = Extract<CharacterAutoAction, { kind: 'attack' | 'ability' }>

export interface AttackRequestState {
    previous?: { action: CharacterAutoAction }
    optimistic?: CharacterAutoAction
    activeIndex?: number
    pendingAttack?: { action: CombatAction; combatId: string | undefined }
}

export function createAttackRequests(state: AttackRequestState, player: () => CharacterSnapshot) {
    return {
        hasPendingAttack(targetKey: string): boolean {
            const mode = player().control?.mode
            return (
                combatTargetKey(state.optimistic) === targetKey ||
                (combatTargetKey(state.pendingAttack?.action) === targetKey &&
                    mode !== 'route' &&
                    mode !== 'follow')
            )
        },
        markAttackPending(action: CombatAction): void {
            state.pendingAttack = { action, combatId: player().combat?.action?.id }
        },
        acknowledgeAttack(): void {
            const pending = state.pendingAttack
            if (!pending) return
            const { combat, control } = player()
            const combatId = combat?.action?.id
            if (
                sameCombatTarget(control?.action, pending.action) ||
                (combatId !== undefined && combatId !== pending.combatId)
            )
                state.pendingAttack = undefined
        },
        rejectAbilityAction: (event: GameEventPayload) =>
            rejectAbilityAction(state, player().id, event),
    }
}

export function isOneShotAttack(action: CharacterAutoAction | undefined): boolean {
    return (action?.kind === 'attack' || action?.kind === 'ability') && action.once === true
}

export function combatTargetKey(action: CharacterAutoAction | undefined): string | undefined {
    if (action?.kind !== 'attack' && action?.kind !== 'ability') return undefined
    if (action.target) return `${action.target.kind}:${action.target.id}`
    return action.targetId ? `character:${action.targetId}` : undefined
}

function sameCombatTarget(
    current: CharacterAutoAction | undefined,
    pending: CombatAction
): boolean {
    return (
        current?.kind === pending.kind &&
        combatTargetKey(current) === combatTargetKey(pending) &&
        (current.kind !== 'ability' ||
            (pending.kind === 'ability' && current.abilityId === pending.abilityId))
    )
}

function rejectAbilityAction(state: AttackRequestState, playerId: string, event: GameEventPayload) {
    const request = rejectedAbilityRequest(playerId, event)
    if (!request) return
    const matches = (action: CharacterAutoAction | undefined) =>
        action?.kind === 'ability' &&
        action.abilityId === request.abilityId &&
        action.targetId === request.targetId &&
        action.target?.id === request.graveId
    if (request.once) {
        if (matches(state.pendingAttack?.action)) state.pendingAttack = undefined
        if (request.unavailable && matches(state.previous?.action)) state.previous = undefined
    } else if (matches(state.optimistic)) {
        state.optimistic = undefined
        state.activeIndex = undefined
    }
}

function rejectedAbilityRequest(playerId: string, event: GameEventPayload) {
    if (event.kind !== 'notice' || event.actorId !== playerId || !event.textMessage?.params) return
    const { key, params } = event.textMessage
    const unavailable = key === 'authored.combat.actionTargetUnavailable'
    if (
        !unavailable &&
        key !== 'authored.combat.lowAbilityEnergy' &&
        key !== 'authored.combat.lowSpellMana'
    )
        return
    const abilityId = params['requestedAbilityId']
    if (typeof abilityId !== 'string') return
    return {
        abilityId,
        targetId: params['requestedTargetId'],
        graveId: params['requestedGraveId'],
        once: params['requestedOnce'] === 1,
        unavailable,
    }
}
