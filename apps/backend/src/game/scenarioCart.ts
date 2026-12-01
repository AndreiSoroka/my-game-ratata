import type {
    ScenarioStep,
    WorldChestSnapshot,
} from '@my-game-ratata/contracts'

import { findCartFrontApproach } from './cartApproach'
import type { GameCharacter } from './character'
import type { GameRoom } from './room'
import { scenarioEventReason, scenarioReason } from './scenarioFeedback'
import { navigateScenario, type ScenarioOutcome } from './scenarioNavigation'
import { retryOutcome } from './scenarioRetries'
import { type ScenarioRuntime, stopScenarioPath } from './scenarioState'
import { visibleScenarioTargets } from './scenarioTargets'
import { canReachCartSide, parkCart } from './worldCart'

export function executeScenarioCartStep(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    step: Extract<ScenarioStep, { kind: 'cart' }>,
    now: number
): ScenarioOutcome {
    if (step.action === 'detach') {
        stopScenarioPath(actor, run)
        return actor.cart === undefined
            ? { state: 'done' }
            : controlScenarioCart(
                  actor,
                  run,
                  room,
                  actor.cart.id,
                  'detach',
                  now
              )
    }
    if (actor.creatureType !== 'humanoid') {
        return {
            state: 'blocked',
            reason: scenarioReason('scenario.cartHumanoidOnly'),
        }
    }
    if (actor.cart !== undefined) {
        return step.cartId === undefined || step.cartId === actor.cart.id
            ? { state: 'done' }
            : {
                  state: 'blocked',
                  reason: scenarioReason('scenario.cartAlreadyHitched'),
              }
    }
    const pinnedId = step.cartId ?? run.step.targetId
    const cart = visibleScenarioTargets(actor, room, 'cart', undefined, now)
        .map((entry) => entry.chest)
        .find(
            (entry) =>
                entry !== undefined &&
                (pinnedId === undefined
                    ? entry.carrierId === undefined
                    : entry.id === pinnedId)
        )
    if (cart === undefined || cart.carrierId !== undefined) {
        stopScenarioPath(actor, run)
        return {
            state: 'blocked',
            reason: scenarioReason('scenario.cartMissing'),
        }
    }
    run.step.targetId = cart.id
    const approach = approachScenarioCart(actor, run, room, cart, now)
    if (approach.state !== 'done') {
        return approach
    }
    return controlScenarioCart(actor, run, room, cart.id, 'attach', now)
}

function controlScenarioCart(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    cartId: string,
    action: 'attach' | 'detach',
    now: number
): ScenarioOutcome {
    if (now - run.step.lastActionAt < 500) {
        return retryOutcome(run)
    }
    run.step.lastActionAt = now
    const result = room.cartActions.handle(
        actor,
        { type: 'cart_control', cartId, action },
        now
    )
    room.publishEvents(result.events)
    if (!result.accepted) {
        run.step.lastFailure = scenarioEventReason(
            'scenario.cartUnavailable',
            result.events,
            result.error
        )
        return retryOutcome(run)
    }
    const attached = actor.cart
    if (action === 'attach' && attached?.id === cartId) {
        run.cartAttachment = {
            id: cartId,
            revision: attached.attachmentRevision,
        }
    } else {
        delete run.cartAttachment
    }
    return { state: 'done' }
}

export function releaseScenarioCart(
    actor: GameCharacter,
    run: ScenarioRuntime | undefined
): void {
    if (run === undefined) {
        return
    }
    const attachment = run.cartAttachment
    delete run.cartAttachment
    if (
        attachment !== undefined &&
        actor.cart?.id === attachment.id &&
        actor.cart.attachmentRevision === attachment.revision
    ) {
        parkCart(actor)
    }
}

export function approachScenarioCart(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    cart: WorldChestSnapshot,
    now: number
): ScenarioOutcome {
    if (actor.cart?.id === cart.id) {
        return { state: 'done' }
    }
    const navigation = room.navigationFor(actor)
    if (cart.facing !== undefined) {
        const geometry = { position: cart.position, facing: cart.facing }
        if (canReachCartSide(actor, geometry, navigation, 'front')) {
            return { state: 'done' }
        }
        const point = findCartFrontApproach(actor, geometry, navigation)
        if (point !== undefined) {
            return navigateScenario(
                actor,
                run,
                room,
                actor.locationId,
                point,
                1,
                now
            )
        }
    }
    stopScenarioPath(actor, run)
    return {
        state: 'blocked',
        reason: scenarioReason('scenario.cartFrontUnreachable'),
    }
}
