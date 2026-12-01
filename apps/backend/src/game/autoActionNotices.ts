import {
    authoredPhrase,
    type AuthoredTextKey,
    type CharacterAutoAction,
    type GameEventPayload,
    isAttackAbility,
} from '@my-game-ratata/contracts'

import { isRepeatedAttack } from './autoActionRules'

export function rejectedAutoActionNotice(
    actorId: string,
    action: CharacterAutoAction | null,
    key: AuthoredTextKey = 'combat.actionTargetUnavailable'
): GameEventPayload {
    return {
        kind: 'notice',
        actorId,
        audienceIds: [actorId],
        ...authoredPhrase(key, requestedTarget(action)),
    }
}

function requestedTarget(
    action: CharacterAutoAction | null
): Record<string, string | number> | undefined {
    if (action?.kind === 'ability' && isAttackAbility(action.abilityId)) {
        return {
            requestedAbilityId: action.abilityId,
            ...(action.targetId === undefined
                ? {}
                : { requestedTargetId: action.targetId }),
            ...(action.target === undefined
                ? {}
                : { requestedGraveId: action.target.id }),
            ...(action.once === true ? { requestedOnce: 1 } : {}),
        }
    }
    if (!isRepeatedAttack(action)) {
        return undefined
    }
    if (action.target !== undefined) {
        return { requestedGraveId: action.target.id }
    }
    return action.targetId === undefined
        ? undefined
        : { requestedTargetId: action.targetId }
}
