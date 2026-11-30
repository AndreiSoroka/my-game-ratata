import type { CharacterAutoAction, CharacterSnapshot } from '@my-game-ratata/contracts'
import { reactive } from 'vue'

import type { HotbarEmit, HotbarProps } from './hotbarActions'
import { bindingMatchesAction, type HotbarBinding } from './hotbarBindings'
import { isTriagePrayer, prayerTriageTargeting } from './hotbarPrayer'

const repeatWindowMs = 300
type AttackAction = Extract<CharacterAutoAction, { kind: 'attack'; once?: never }>
interface AttackRetarget {
    key: string
    previous: AttackAction
    lost: boolean
    manual: boolean
    previousManualKeys: readonly string[]
}
export interface AttackSelectionRecovery {
    targetKey: string | undefined
    manual?: true
}

interface GestureState {
    previous?: { index: number; at: number; action: CharacterAutoAction }
    optimistic?: CharacterAutoAction
    expectedSelection?: { key: string | undefined }
    retarget?: AttackRetarget
    pendingAttack?: { targetKey: string; combatId: string | undefined }
    activeIndex?: number
    lastFood?: { index: number; at: number }
    suppressServer: boolean
}
export function createGestures(
    props: HotbarProps,
    emit: HotbarEmit,
    bindings: () => (HotbarBinding | null)[]
) {
    const state = reactive<GestureState>({ suppressServer: false })
    const reset = () => {
        state.previous = undefined
        state.optimistic = undefined
        state.expectedSelection = undefined
        state.retarget = undefined
        state.pendingAttack = undefined
        state.activeIndex = undefined
        state.lastFood = undefined
        state.suppressServer = true
    }
    const serverRepeat = () => {
        const serverAction = props.player.control?.action
        return serverAction?.kind === 'attack' && serverAction.once === true
            ? undefined
            : serverAction
    }
    const action = () => state.optimistic ?? (state.suppressServer ? undefined : serverRepeat())
    const triageAbility = () => {
        const current = action()
        return isTriagePrayer(current) ? current.abilityId : undefined
    }
    const resetSelection = () => {
        if (!triageAbility() && !isTriagePrayer(state.previous?.action)) reset()
    }
    const activeIndex = () =>
        state.activeIndex ??
        bindings().findIndex((binding) => bindingMatchesAction(binding, action()))
    const { confirmRetarget, ...attackRecovery } = createAttackRecovery(state, serverRepeat, emit)
    const repeatControls = createRepeatGesture(state, emit, { action, activeIndex, reset, props })
    return {
        reset,
        resetSelection,
        triageAbility,
        ...attackRecovery,
        acknowledge(): void {
            const repeat = serverRepeat()
            confirmRetarget(repeat)
            acknowledge(state, props.player, repeat)
        },
        syncPrayerFocus(targetId: string | undefined, graveId: string | undefined): void {
            if (triageAbility()) emitPrayerFocus(emit, targetId, graveId)
        },
        keepAttackSelection(key: string | undefined): void {
            state.expectedSelection = { key }
        },
        syncTarget(key: string | undefined): void {
            const expected = state.expectedSelection
            state.expectedSelection = undefined
            if (!expected || expected.key !== key) resetSelection()
        },
        hasPendingAttack: (targetKey: string) => hasPendingAttack(state, props.player, targetKey),
        markAttackPending: (attack: CharacterAutoAction) =>
            markAttackPending(state, props.player, attack),
        active: (index: number, binding: HotbarBinding | null) =>
            index === activeIndex() && bindingMatchesAction(binding, action()),
        rememberFood: (index: number) => {
            state.lastFood = { index, at: performance.now() }
        },
        consumeFood: (index: number): boolean => {
            const now = performance.now()
            if (state.lastFood?.index === index && now - state.lastFood.at <= repeatWindowMs)
                return false
            reset()
            return true
        },
        remember: (index: number, next: CharacterAutoAction) => {
            state.previous = { index, at: performance.now(), action: next }
        },
        ...repeatControls,
    }
}

function emitPrayerFocus(emit: HotbarEmit, targetId?: string, graveId?: string): void {
    emit(
        'command',
        graveId === undefined
            ? { type: 'set_prayer_focus', targetId: targetId ?? null }
            : { type: 'set_prayer_focus', target: { kind: 'grave', id: graveId } }
    )
}

function createAttackRecovery(
    state: GestureState,
    serverRepeat: () => CharacterAutoAction | undefined,
    emit: HotbarEmit
) {
    return {
        confirmRetarget(repeat: CharacterAutoAction | undefined): void {
            const retarget = state.retarget
            if (!retarget || attackTargetKey(repeat) !== retarget.key) return
            state.retarget = undefined
            if (retarget.lost) emit('restoreAttackSelection', retarget.key, retarget.manual)
        },
        loseAttackRetarget(key: string): AttackSelectionRecovery | undefined {
            const retarget = state.retarget
            const repeat = serverRepeat()
            const actualKey = attackTargetKey(repeat)
            if (retarget?.key !== key || actualKey === key) return undefined
            retarget.lost = true
            state.optimistic = repeat === undefined ? retarget.previous : undefined
            return recoverAttackSelection(retarget, actualKey)
        },
        rejectAttackRetarget(key: string): AttackSelectionRecovery | undefined {
            const retarget = state.retarget
            if (retarget?.key !== key) {
                if (attackTargetKey(state.optimistic) === key) state.optimistic = undefined
                return undefined
            }
            state.retarget = undefined
            state.optimistic = undefined
            return recoverAttackSelection(retarget, attackTargetKey(serverRepeat()))
        },
    }
}

function recoverAttackSelection(
    retarget: AttackRetarget,
    actualKey: string | undefined
): AttackSelectionRecovery {
    const targetKey = actualKey ?? attackTargetKey(retarget.previous)
    return {
        targetKey,
        ...(targetKey && retarget.previousManualKeys.includes(targetKey) && { manual: true }),
    }
}

function createRepeatGesture(
    state: GestureState,
    emit: HotbarEmit,
    controls: {
        action: () => CharacterAutoAction | undefined
        activeIndex: () => number
        reset: () => void
        props: HotbarProps
    }
) {
    function showRepeat(index: number, next: CharacterAutoAction): void {
        state.optimistic = next
        state.activeIndex = index
        state.suppressServer = false
        state.previous = undefined
        emit('command', { type: 'auto_action', action: next })
    }
    function retarget(
        attack: AttackAction,
        active: CharacterAutoAction | undefined,
        manual?: { previous: boolean }
    ): boolean {
        const key = attackTargetKey(attack)
        if (!key || active?.kind !== 'attack' || active.once === true) return false
        const previousKey = attackTargetKey(active)
        if (key !== previousKey) {
            const manualKeys = state.retarget?.previousManualKeys ?? []
            state.retarget = {
                key,
                previous: active,
                lost: false,
                manual: manual !== undefined,
                previousManualKeys:
                    manual?.previous && previousKey ? [...manualKeys, previousKey] : manualKeys,
            }
            showRepeat(controls.activeIndex(), attack)
        }
        return true
    }
    function repeat(index: number, binding: HotbarBinding, attack?: AttackAction | null): boolean {
        const active = controls.action()
        if (active) {
            if (bindingMatchesAction(binding, active)) {
                if (attack) retarget(attack, active)
                return true
            }
            emit('command', { type: 'auto_action', action: null })
            controls.reset()
            return false
        }
        const next = repeatAction(state, index, binding, controls.props, attack)
        if (!next) return false
        showRepeat(index, next)
        return true
    }
    return {
        repeat,
        retargetAttack: (targetId: string, previous: boolean) =>
            retarget({ kind: 'attack', targetId }, controls.action(), { previous }),
    }
}

function repeatAction(
    state: GestureState,
    index: number,
    binding: HotbarBinding,
    props: HotbarProps,
    attack?: AttackAction | null
): CharacterAutoAction | undefined {
    const previous = state.previous
    if (
        previous?.index !== index ||
        performance.now() - previous.at > repeatWindowMs ||
        binding.kind === 'item' ||
        attack === null
    )
        return undefined
    return attack ?? plainAction(previous.action, props)
}
function attackTargetKey(action: CharacterAutoAction | undefined): string | undefined {
    if (action?.kind !== 'attack') return undefined
    if (action.target) return `${action.target.kind}:${action.target.id}`
    return action.targetId ? `character:${action.targetId}` : undefined
}
function hasPendingAttack(
    state: GestureState,
    player: CharacterSnapshot,
    targetKey: string
): boolean {
    const mode = player.control?.mode
    return (
        attackTargetKey(state.optimistic) === targetKey ||
        (state.pendingAttack?.targetKey === targetKey && mode !== 'route' && mode !== 'follow')
    )
}
function markAttackPending(
    state: GestureState,
    player: CharacterSnapshot,
    attack: CharacterAutoAction
): void {
    const targetKey = attackTargetKey(attack)
    if (targetKey) state.pendingAttack = { targetKey, combatId: player.combat?.action?.id }
}
function acknowledge(
    state: GestureState,
    player: CharacterSnapshot,
    repeat: CharacterAutoAction | undefined
): void {
    const pending = state.pendingAttack
    const combatId = player.combat?.action?.id
    if (
        pending &&
        (attackTargetKey(player.control?.action) === pending.targetKey ||
            (combatId !== undefined && combatId !== pending.combatId))
    )
        state.pendingAttack = undefined
    if (sameRepeat(repeat, state.optimistic)) state.optimistic = undefined
    if (repeat === undefined && state.optimistic === undefined) {
        state.activeIndex = undefined
        state.suppressServer = false
    }
}
function sameRepeat(
    repeat: CharacterAutoAction | undefined,
    optimistic: CharacterAutoAction | undefined
): boolean {
    // A focus update can reach the server before the enable acknowledgement is published.
    return isTriagePrayer(repeat) && isTriagePrayer(optimistic)
        ? repeat.abilityId === optimistic.abilityId
        : JSON.stringify(repeat) === JSON.stringify(optimistic)
}
/** Vue wraps local gesture state; commands stay plain serializable messages. */
function plainAction(
    action: CharacterAutoAction,
    { prayerFocusId, prayerFocusGrave }: HotbarProps
): CharacterAutoAction {
    if (isTriagePrayer(action))
        return { ...action, targeting: prayerTriageTargeting(prayerFocusId, prayerFocusGrave) }
    if (action.kind === 'prayer')
        return {
            kind: 'prayer',
            abilityId: action.abilityId ?? 'pray',
            intent: { ...action.intent },
        }
    return { ...action }
}
