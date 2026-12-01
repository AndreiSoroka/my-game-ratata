import {
    PURSUIT_RULES,
    type Vector2,
    type WorldLocation,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { visibilityRadius } from './characterSight'
import { available } from './crimeRules'
import type { DungeonPassage } from './dungeonMapData'
import { canTargetByFaction } from './factions'
import { distance } from './math'
import type { NavigationService } from './navigation'
import { pursuits, returnFromPursuit } from './pursuitState'

const springPursuitFloorRange = 2

export function withinSpringSlimeRange(
    actor: GameCharacter,
    location: WorldLocation
): boolean {
    return (
        actor.dungeonSpringHome === undefined ||
        springFloorDistance(actor, location) <= springPursuitFloorRange
    )
}

function springFloorDistance(
    actor: GameCharacter,
    { dungeonId, floor }: WorldLocation
): number {
    const home = actor.dungeonSpringHome
    return home !== undefined &&
        dungeonId === home.dungeonId &&
        floor !== undefined
        ? Math.abs(floor - home.floor)
        : Infinity
}

/** Record only a successful stair crossing seen from its source floor. */
export function rememberPursuitDungeonStair(
    target: GameCharacter,
    passage: DungeonPassage,
    point: Vector2,
    destination: WorldLocation,
    characters: Iterable<GameCharacter>,
    navigation: NavigationService,
    now: number
): void {
    for (const actor of characters) {
        const state = pursuits.get(actor)
        if (
            actor.dungeonSpringHome === undefined ||
            state?.phase !== 'chase' ||
            state.targetId !== target.id ||
            actor.locationId !== target.locationId ||
            !available(actor) ||
            !canTargetByFaction(actor, target, now) ||
            distance(actor.position, point) >
                visibilityRadius(actor, target, state.sightRadius, now) ||
            !navigation.hasLineOfSight(actor.position, point)
        ) {
            continue
        }
        if (!withinSpringSlimeRange(actor, destination)) {
            returnFromPursuit(actor)
            continue
        }
        state.crossing = {
            from: actor.locationId,
            to: destination.id,
            passageId: passage.id,
            expiresAt: now + PURSUIT_RULES.observedExitMs,
        }
        state.lastPlanAt = -Infinity
    }
}

export function canSpringSlimeTakeStair(
    actor: GameCharacter,
    passage: DungeonPassage,
    source: WorldLocation,
    destination: WorldLocation,
    now: number
): boolean {
    const state = pursuits.get(actor)
    if (
        !withinSpringSlimeRange(actor, source) ||
        !withinSpringSlimeRange(actor, destination)
    ) {
        return false
    }
    if (state?.phase === 'return') {
        return (
            springFloorDistance(actor, destination) <
            springFloorDistance(actor, source)
        )
    }
    const crossing = state?.crossing
    return (
        crossing !== undefined &&
        'passageId' in crossing &&
        crossing.from === source.id &&
        crossing.to === destination.id &&
        crossing.passageId === passage.id &&
        now < crossing.expiresAt
    )
}

export function recordSpringSlimeStairArrival(actor: GameCharacter): void {
    const state = pursuits.get(actor)
    if (state !== undefined) {
        // A reciprocal landing reveals no position beyond this stairwell.
        state.lastKnown = { ...actor.position }
        state.lastPlanAt = -Infinity
        delete state.crossing
    }
}
