import {
    authoredPhrase,
    authoredRussian,
    type GameEventPayload,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { RouteEnqueueResult } from './characterRoute'

const routeRejectionKeys = {
    unavailable: 'route.actorUnavailable',
    full: 'route.full',
    unreachable: 'route.noApproach',
} as const satisfies Record<
    Extract<RouteEnqueueResult, { accepted: false }>['reason'],
    string
>

export const routeRejectionText = (
    reason: keyof typeof routeRejectionKeys
): string => authoredRussian(routeRejectionKeys[reason])

export function routeCommandFeedback(
    actor: GameCharacter,
    result: RouteEnqueueResult
): GameEventPayload[] {
    const notice = result.accepted
        ? result.adjusted
            ? authoredPhrase('route.pointMoved', { point: result.point.number })
            : undefined
        : authoredPhrase(routeRejectionKeys[result.reason])
    return notice === undefined
        ? []
        : [
              {
                  kind: 'notice',
                  actorId: actor.id,
                  audienceIds: [actor.id],
                  ...notice,
              },
          ]
}
