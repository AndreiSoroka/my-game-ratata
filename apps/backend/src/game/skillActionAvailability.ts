import { ashTargetCastInProgress } from './abilityState'
import type { GameCharacter } from './character'
import { canWalkDuringPrayer } from './combatMovement'
import { activeMagicChannel, magicAttackWindingUp } from './magicState'

interface SkillActionOptions {
    interruptWalkingPrayer?: boolean
    allowMagicChannel?: boolean
}

export function canPerformSkillAction(
    actor: GameCharacter,
    now: number,
    options?: SkillActionOptions
): boolean {
    return (
        actor.trainingTarget === undefined &&
        actor.alive &&
        !actor.tags.has('offline') &&
        !actor.tags.has('state.retired') &&
        actor.stunUntil <= now &&
        actor.combat.readyAt <= now &&
        !actor.combat.defensiveStance &&
        abilityAllowsAction(actor, now, options)
    )
}

function abilityAllowsAction(
    actor: GameCharacter,
    now: number,
    options?: SkillActionOptions
): boolean {
    return (
        !magicAttackWindingUp(actor) &&
        !ashTargetCastInProgress(actor) &&
        (options?.allowMagicChannel === true ||
            activeMagicChannel(actor, now) === undefined) &&
        ((actor.abilities.casting === null && !actor.isActionLocked(now)) ||
            (options?.interruptWalkingPrayer === true &&
                canWalkDuringPrayer(actor)))
    )
}
