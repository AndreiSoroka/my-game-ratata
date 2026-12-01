import type { GameEventPayload, Vector2 } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { clearCharacterRoute } from './characterRoute'
import type { PendingAttackHit } from './characterState'
import { portalReach } from './cityPortals'
import type { AttackContext } from './combat'
import { arrowPhaseEvent } from './combatArchery'
import { attackDelivery } from './combatDefense'
import { invalidateWeaponAction } from './combatState'
import { creditFatZombieKill } from './fatZombieConstellation'
import { fatZombieBonuses } from './fatZombieModifiers'
import { limitMovementByChains, magicRootedUntil } from './magicState'
import {
    distance,
    facingDirection,
    moveToward,
    normalize,
    zeroVector,
} from './math'
import type { MovementLeg } from './movement'
import type { NavigationService } from './navigation'
import { markPositionDiscontinuity } from './positionDiscontinuity'
import {
    isInsideTravelZone,
    type TravelZone,
    travelZoneBounds,
    travelZoneEntryFraction,
} from './travelZone'
import { parkCart } from './worldCart'

const zoneClearance = 1e-5
const shoveEnergyDrain = 25

/** Runs only for positive damage to health after the ordinary defenses. */
export function resolveFatZombieMeleeHit(
    context: AttackContext,
    attack: PendingAttackHit,
    target: GameCharacter
): GameEventPayload[] {
    const { actor, navigation, now } = context
    if (
        actor.archetype !== 'fat_zombie' ||
        attack.origin !== 'basic' ||
        attack.abilityId !== undefined ||
        attackDelivery(attack) !== 'melee_physical' ||
        actor.locationId !== target.locationId
    ) {
        return []
    }
    if (!target.alive) {
        creditFatZombieKill(actor, target)
        return []
    }
    if (navigation === undefined || magicRootedUntil(target, now) > now) {
        return []
    }
    const direction = pushDirection(actor, target)
    const length =
        fatZombieBonuses(actor).pushTiles *
        Math.min(navigation.grid.tileWidth, navigation.grid.tileHeight)
    const movement: MovementLeg[] = []
    const destination = resolvePush(
        target,
        { x: direction.x * length, y: direction.y * length },
        navigation,
        activeTravelZones(context, navigation),
        now,
        movement
    )
    if (distance(target.position, destination) <= zoneClearance) {
        return []
    }
    target.drainEnergy(shoveEnergyDrain)
    parkCart(target)
    target.position = destination
    target.velocity = zeroVector()
    clearCharacterRoute(target)
    target.clearPath()
    target.movement.dashUntil = 0
    markPositionDiscontinuity(target)
    return [
        ...interruptDisplacedAttack(target, now),
        ...(context.onShove?.(target, movement) ?? []),
    ]
}

function activeTravelZones(
    { actor, now, portals }: AttackContext,
    navigation: NavigationService
): readonly TravelZone[] {
    const triggerRadius = portalReach(navigation)
    return [
        ...(navigation.grid.dungeonPassages ?? []),
        ...(portals?.snapshot(actor.locationId, now) ?? []).map(
            ({ position }) => ({ position, triggerRadius })
        ),
    ]
}

function pushDirection(actor: GameCharacter, target: GameCharacter): Vector2 {
    const away = {
        x: target.position.x - actor.position.x,
        y: target.position.y - actor.position.y,
    }
    return away.x === 0 && away.y === 0
        ? facingDirection(actor.facing)
        : normalize(away)
}

function resolvePush(
    target: GameCharacter,
    delta: Vector2,
    navigation: NavigationService,
    protectedZones: readonly TravelZone[],
    now: number,
    movement: MovementLeg[]
): Vector2 {
    let destination = target.position
    let stopped = false
    navigation.moveWithCollision(destination, delta, (from, to) => {
        if (stopped) {
            return
        }
        const outside = stopBeforeZone(from, to, protectedZones)
        destination = limitMovementByChains(target, outside, now, from)
        if (destination.x !== from.x || destination.y !== from.y) {
            movement.push({ from, to: destination })
        }
        stopped =
            destination !== to ||
            magicRootedUntil(target, now, destination) > now
    })
    return destination
}

function stopBeforeZone(
    from: Vector2,
    to: Vector2,
    zones: readonly TravelZone[]
): Vector2 {
    let entry = Infinity
    for (const zone of zones) {
        if (isInsideTravelZone(from, zone)) {
            const { x, y, width, height } = travelZoneBounds(zone)
            const inward =
                (to.x - from.x) * (x + width / 2 - from.x) +
                (to.y - from.y) * (y + height / 2 - from.y)
            if (inward > 0) {
                return from
            }
        } else {
            entry = Math.min(
                entry,
                travelZoneEntryFraction(from, to, zone) ?? Infinity
            )
        }
    }
    return entry === Infinity
        ? to
        : moveToward(
              from,
              to,
              Math.max(0, distance(from, to) * entry - zoneClearance)
          )
}

function interruptDisplacedAttack(
    target: GameCharacter,
    now: number
): GameEventPayload[] {
    const pending = target.pendingAttack
    if (pending === undefined) {
        return []
    }
    invalidateWeaponAction(target, now)
    return pending.arrow?.abilityId === 'sniper_shot'
        ? [arrowPhaseEvent(target, pending, 'interrupted')]
        : []
}
