import type { Vector2 } from '@my-game-ratata/contracts'

import { advanceAshRegionalTravel } from './ashRegionalTravel'
import {
    ashAssaultTarget,
    ashSkeletonBond,
    ashSkeletonGuard,
    type AshSkeletonOrder,
    ashSkeletonOrder,
    ashSkeletonOwnerId,
    ashSummonWanders,
} from './ashSkeletonState'
import type { GameCharacter } from './character'
import {
    findAttackApproachPath,
    findSpacedAttackApproachPath,
    findStandingApproach,
} from './characterSpacing'
import { isTargetInAttackRange } from './combat'
import { distance } from './math'
import { canHoldAttackPosition, type MobSpacing } from './mobSpacing'
import type { NavigationService } from './navigation'
import { requestNpcAttack } from './npcAbilities'
import { findVisibleTarget } from './queries'
import type { GameRoom } from './room'

const orderPlans = new WeakMap<GameCharacter, number>()
const commandRadius = 112

export function advanceAshSkeleton(
    actor: GameCharacter,
    room: GameRoom,
    now: number,
    spacing: MobSpacing
): boolean {
    const bond = ashSkeletonBond(actor)
    const order = ashSkeletonOrder(actor)
    const ownerId = ashSkeletonOwnerId(actor)
    if (ownerId === undefined || ashSummonWanders(actor)) {
        return false
    }
    if (actor.stunUntil > now || actor.isActionLocked(now)) {
        return true
    }
    const owner = room.getCharacter(ownerId)
    const navigation = room.navigationFor(actor)
    const guard = ashSkeletonGuard(actor)
    const destination =
        bond === undefined
            ? undefined
            : crossingDestination(actor, owner, order, guard)
    if (destination !== undefined) {
        advanceAshRegionalTravel(actor, destination, navigation, now)
        return true
    }
    const anchor = orderAnchor(order, actor, owner, guard)
    if (anchor === undefined) {
        actor.clearPath()
        return true
    }
    const hunt = order?.kind === 'hunt_slimes'
    advanceLocalOrder(actor, room, now, spacing, {
        anchor,
        navigation,
        hunt,
        range: guard !== undefined || hunt ? navigation.grid.tileWidth : 28,
    })
    return true
}

function advanceLocalOrder(
    actor: GameCharacter,
    room: GameRoom,
    now: number,
    spacing: MobSpacing,
    {
        anchor,
        navigation,
        hunt,
        range,
    }: {
        anchor: Vector2
        navigation: NavigationService
        hunt: boolean
        range: number
    }
): void {
    const characters = room.charactersFor(actor)
    const enemies = orderTargets(characters, anchor, hunt)
    const target = chooseTarget(actor, enemies, navigation, now)
    if (
        spacing.update(actor, characters, navigation, now, target?.id) ||
        (canHoldAttackPosition(actor, target) &&
            attackTarget(actor, target, room, now, navigation.grid.tileWidth))
    ) {
        return
    }
    if (now < (orderPlans.get(actor) ?? 0)) {
        return
    }
    orderPlans.set(actor, now + 400)
    if (target === undefined) {
        holdNearAnchor(actor, anchor, room, range)
    } else {
        actor.setPath(
            findSpacedAttackApproachPath(
                actor,
                target,
                navigation,
                characters
            ) ?? findAttackApproachPath(actor, target, navigation)
        )
    }
}

function crossingDestination(
    actor: GameCharacter,
    owner: GameCharacter | undefined,
    order: AshSkeletonOrder | undefined,
    guard: ReturnType<typeof ashSkeletonGuard>
): string | undefined {
    if (owner?.alive !== true || order?.kind === 'hunt_slimes') {
        return undefined
    }
    const location = guard?.locationId ?? owner.locationId
    return location === actor.locationId ? undefined : location
}

function chooseTarget(
    actor: GameCharacter,
    enemies: GameCharacter[],
    navigation: NavigationService,
    now: number
): GameCharacter | undefined {
    const assigned = ashAssaultTarget(actor)
    const ordered =
        assigned !== undefined && enemies.includes(assigned)
            ? findVisibleTarget(
                  [assigned],
                  navigation,
                  actor,
                  commandRadius,
                  now
              )
            : undefined
    return (
        ordered ??
        findVisibleTarget(enemies, navigation, actor, commandRadius, now)
    )
}

function holdNearAnchor(
    actor: GameCharacter,
    anchor: Vector2,
    room: GameRoom,
    range: number
): void {
    const approach = findStandingApproach(actor, anchor, room, range, true)
    if (approach.kind === 'approaching') {
        actor.setPath(approach.path)
    } else if (approach.kind !== 'followingPath') {
        actor.clearPath()
    }
}

function attackTarget(
    actor: GameCharacter,
    target: GameCharacter,
    room: GameRoom,
    now: number,
    tileWidth: number
): boolean {
    actor.updateFacing({
        x: target.position.x - actor.position.x,
        y: target.position.y - actor.position.y,
    })
    if (!isTargetInAttackRange(actor, target, tileWidth)) {
        return false
    }
    actor.clearPath()
    requestNpcAttack(actor, target, room, now, true)
    return true
}

function orderAnchor(
    order: AshSkeletonOrder | undefined,
    actor: GameCharacter,
    owner: GameCharacter | undefined,
    guard: ReturnType<typeof ashSkeletonGuard>
): Vector2 | undefined {
    if (order?.kind === 'hunt_slimes') {
        return order.anchor
    }
    if (guard !== undefined) {
        return guard.locationId === actor.locationId
            ? guard.position
            : undefined
    }
    return owner?.alive === true && owner.locationId === actor.locationId
        ? owner.position
        : undefined
}

function orderTargets(
    targets: GameCharacter[],
    anchor: Vector2,
    hunt: boolean
): GameCharacter[] {
    return targets.filter(
        (target) =>
            distance(anchor, target.position) <= commandRadius &&
            (target.creatureType === 'ooze') === hunt
    )
}
