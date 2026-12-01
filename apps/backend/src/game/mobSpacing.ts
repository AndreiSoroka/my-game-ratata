import type { Vector2 } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import {
    characterClearance as clearance,
    findSpacedAttackApproachPath,
    insideTravelEdges,
    liveSpacingPeer,
    sideStepDestination,
    spacingEpsilon,
    stepAsideDistance as stepAside,
} from './characterSpacing'
import { distance, moveToward } from './math'
import type { NavigationService } from './navigation'

/** A controller yields with ordinary movement; it never pushes or relocates another actor. */
export class MobSpacing {
    private replanAt = 0

    public update(
        actor: GameCharacter,
        characters: readonly GameCharacter[],
        navigation: NavigationService,
        now: number,
        targetId?: string
    ): boolean {
        if (actor.stunUntil > now || actor.isActionLocked(now)) {
            return false
        }
        const peers = characters.filter(
            (other) =>
                liveSpacingPeer(actor, other) &&
                ((actor.archetype === 'skeleton' &&
                    other.archetype === 'skeleton') ||
                    (other.id !== targetId &&
                        other.faction === actor.faction)) &&
                distance(actor.position, other.position) < stepAside * 3
        )
        const ahead = lookAhead(actor)
        const yields = peers.some(
            (other) =>
                (other.controllerKind === 'network_player' ||
                    actor.id > other.id) &&
                (tooClose(actor.position, other.position) ||
                    (ahead !== undefined &&
                        other.id !== targetId &&
                        tooClose(ahead, other.position)))
        )
        if (!yields) {
            return false
        }
        if (
            now < this.replanAt &&
            (actor.hasPath() || actor.archetype === 'skeleton')
        ) {
            return true
        }
        const target = characters.find((other) => other.id === targetId)
        const combatPath =
            target === undefined
                ? undefined
                : findSpacedAttackApproachPath(
                      actor,
                      target,
                      navigation,
                      characters
                  )
        const path =
            combatPath !== undefined && combatPath.length > 0
                ? combatPath
                : (sideStepPath(actor, peers, navigation) ?? combatPath)
        if (path === undefined) {
            return false
        }
        actor.setPath(path)
        this.replanAt = now + 300
        return true
    }
}

function sideStepPath(
    actor: GameCharacter,
    peers: readonly GameCharacter[],
    navigation: NavigationService
): Vector2[] | undefined {
    const points = peers.flatMap((other) => {
        const planned = other.nextPathPoint()
        return planned !== undefined &&
            distance(other.position, planned) <= stepAside * 2
            ? [other.position, planned]
            : [other.position]
    })
    const goal = actor.path.at(-1)
    const destination = sideStepDestination(
        actor,
        points,
        navigation,
        actor.archetype === 'skeleton'
            ? (point) =>
                  insideTravelEdges(point, navigation) &&
                  (goal === undefined ||
                      distance(point, goal) <= distance(actor.position, goal))
            : undefined
    )
    return destination === undefined ? undefined : [destination]
}

function tooClose(a: Vector2, b: Vector2): boolean {
    return distance(a, b) + spacingEpsilon < clearance
}

export function canHoldAttackPosition(
    actor: GameCharacter,
    target: GameCharacter | undefined
): target is GameCharacter {
    return (
        target !== undefined &&
        (actor.archetype !== 'skeleton' ||
            target.archetype !== 'skeleton' ||
            !tooClose(actor.position, target.position))
    )
}

function lookAhead(actor: GameCharacter): Vector2 | undefined {
    const next = actor.nextPathPoint()
    if (next === undefined) {
        return undefined
    }
    return moveToward(actor.position, next, clearance)
}
