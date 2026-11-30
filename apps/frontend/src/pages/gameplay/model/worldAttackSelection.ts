import type { CharacterSnapshot, GameEventPayload, WorldSnapshot } from '@my-game-ratata/contracts'
import type { ComputedRef } from 'vue'

import type { RatataGame } from '../../../game/runtime/ratataGame'
import { relation } from '../../../game/ui/combatTargeting'
import {
    selectableWorldTargets,
    type WorldSelectionTarget,
    type WorldTargetVisibility,
} from '../../../game/ui/worldTargetSelection'

interface AttackSelectionProps {
    game?: Pick<RatataGame, 'isInteractionVisible'>
    snapshot: WorldSnapshot
    player: CharacterSnapshot
    characters: CharacterSnapshot[]
}
interface AttackSelectionState {
    visible: WorldTargetVisibility
    tileSize: () => number
    focusedTarget: ComputedRef<WorldSelectionTarget | undefined>
    canSelect: (key: string | undefined) => boolean
    setSelection: (key: string | undefined) => void
}

export function createWorldAttackSelection(
    props: AttackSelectionProps,
    state: AttackSelectionState,
    keepAttackSelection: (key: string | undefined) => void
) {
    function acquireAttackTarget(): string | undefined {
        const training =
            !state.focusedTarget.value && (props.player.basicAttackKind ?? 'melee') === 'melee'
        const nearest = nearestTarget(props, state, training)
        if (!nearest || !state.canSelect(nearest.key)) return undefined
        // The attack command replaces control. Selection must not cancel the old command first.
        state.setSelection(nearest.key)
        return nearest.id
    }
    function restoreAttackSelection(key: string | undefined): void {
        const previous = state.focusedTarget.value?.key
        state.setSelection(state.canSelect(key) ? key : undefined)
        const target = state.focusedTarget.value
        if (target?.key !== previous)
            keepAttackSelection(
                target?.kind === 'character' || target?.kind === 'grave' ? target.key : undefined
            )
    }
    return {
        acquireAttackTarget,
        hasHostileAttackTarget: () => nearestTarget(props, state, false) !== undefined,
        restoreAttackSelection,
    }
}

function nearestTarget(
    props: AttackSelectionProps,
    state: AttackSelectionState,
    training: boolean
) {
    const characters = props.characters.filter(
        (actor) =>
            actor.alive &&
            !actor.life?.retired &&
            (actor.trainingTarget ? training : relation(actor, props.player) === 'hostile')
    )
    const targets = selectableWorldTargets(props.snapshot, props.player, {
        characters,
        tileSize: state.tileSize(),
        isVisible: (candidate) =>
            candidate.kind === 'character' &&
            state.visible(candidate) &&
            props.game?.isInteractionVisible?.(candidate.position, undefined, Infinity) === true,
    })
    if (!training) return targets[0]
    const hostileIds = new Set(
        characters.filter((actor) => !actor.trainingTarget).map(({ id }) => id)
    )
    return targets.find((target) => hostileIds.has(target.id)) ?? targets[0]
}

export function rejectedAttackTargetKey(
    event: GameEventPayload,
    actorId: string
): string | undefined {
    const requestedTargetId = event.textMessage?.params?.['requestedTargetId']
    if (
        event.kind === 'notice' &&
        event.actorId === actorId &&
        event.textMessage?.key === 'authored.combat.actionTargetUnavailable' &&
        typeof requestedTargetId === 'string'
    )
        return `character:${requestedTargetId}`
    return undefined
}
