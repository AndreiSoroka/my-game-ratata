import type { GameEventPayload, Vector2 } from '@my-game-ratata/contracts'

import type { AgentDecisionResult, CompanionWorld } from './agentDecisions'
import type { GameCharacter } from './character'
import { enqueueCharacterRoute } from './characterRoute'
import { cancelSniperAim } from './combatArchery'
import { canWalkDuringPrayer } from './combatMovement'
import { cancelEquipmentChange } from './equipmentChange'
import { cancelMagicChannel } from './magicState'
import { cancelPrayerCast } from './prayerCancellation'
import {
    routeCommandFeedback,
    routeRejectionText,
} from './routeCommandFeedback'

export function applyAgentRoute(
    character: GameCharacter,
    target: Vector2,
    append: boolean,
    world: CompanionWorld,
    now: number
): AgentDecisionResult {
    const navigation = world.navigationFor(character)
    if (
        target.x < 0 ||
        target.y < 0 ||
        target.x > navigation.summary.worldWidth ||
        target.y > navigation.summary.worldHeight
    ) {
        return {
            accepted: false,
            error: 'Destination is outside this location',
            events: [],
        }
    }
    const events: GameEventPayload[] = []
    const result = enqueueCharacterRoute(
        character,
        target,
        append,
        navigation,
        now,
        () => {
            world.requestControl?.(character, { type: 'cancel_control' }, now)
        }
    )
    if (result.accepted) {
        events.push(...cancelEquipmentChange(character, now).events)
        if (!canWalkDuringPrayer(character)) {
            events.push(...cancelPrayerCast(character, now))
        }
        events.push(
            ...cancelMagicChannel(character, now),
            ...cancelSniperAim(character, now)
        )
    }
    events.push(...routeCommandFeedback(character, result))
    return {
        accepted: result.accepted,
        error: result.accepted ? null : routeRejectionText(result.reason),
        events,
    }
}

export function applyAgentPortal(
    actor: GameCharacter,
    world: CompanionWorld,
    endpointId: string,
    now: number
): AgentDecisionResult {
    const locationId = actor.locationId
    const events = world.requestPortalUse?.(actor, endpointId, now) ?? []
    const accepted = actor.locationId !== locationId
    return {
        accepted,
        error: accepted ? null : 'Portal is unavailable',
        events,
    }
}
