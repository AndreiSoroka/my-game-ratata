import type {
    AgentDecision,
    WorldChestSnapshot,
} from '@my-game-ratata/contracts'

import { findCartFrontApproach } from '../game/cartApproach'
import type { GameCharacter } from '../game/character'
import { visibleBuildingPoint } from '../game/mapBuildings'
import { distance } from '../game/math'
import { NPC_OBSERVATION_RADIUS } from '../game/queries'
import type { GameRoom } from '../game/room'
import { canReachCartSide } from '../game/worldCart'
import { stopNpcCart } from './cartTask'
import { npcGuideTargetError, resolveNpcGuideGoal } from './guideTargets'
import type { NpcAiActorState } from './runtimeState'
import type { NpcAiReply } from './types'

function localCart(room: GameRoom, actor: GameCharacter, id: string) {
    return room.scenarioEnvironment(actor).chests.find(
        (
            entry
        ): entry is WorldChestSnapshot & {
            facing: NonNullable<WorldChestSnapshot['facing']>
        } =>
            entry.kind === 'cart' &&
            entry.id === id &&
            entry.facing !== undefined
    )
}

export function visibleCart(room: GameRoom, actor: GameCharacter, id: string) {
    const cart = localCart(room, actor, id)
    const navigation = room.navigationFor(actor)
    return cart !== undefined &&
        visibleBuildingPoint(
            navigation.grid.buildings ?? [],
            actor.position,
            cart.position
        ) &&
        distance(actor.position, cart.position) <= NPC_OBSERVATION_RADIUS &&
        navigation.hasLineOfSight(actor.position, cart.position)
        ? cart
        : undefined
}

export type CartDecision = Extract<AgentDecision, { type: 'tow_cart' }>

function addressedCartConsent(
    event: NonNullable<NpcAiActorState['dialogue']>,
    reply: NpcAiReply
): boolean {
    return (
        event.system !== true &&
        (event.channel === 'whisper' || event.nearby === 'addressed') &&
        (reply.taskAcceptance === 'accept' ||
            reply.taskAcceptance === 'replace') &&
        reply.companionOrder == null
    )
}

export function npcCartDecisionProblem(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    reply: NpcAiReply,
    decision: CartDecision,
    now: number
): string | undefined {
    const event = state.dialogue
    if (event === undefined || !addressedCartConsent(event, reply)) {
        return 'Для тележки нужно согласие на адресованную просьбу.'
    }
    if (actor.creatureType !== 'humanoid') {
        return 'Я не могу тянуть тележку.'
    }
    if (decision.mode === 'stop') {
        return ownsCartTask(state, event.senderId, decision.cartId)
            ? undefined
            : 'У нас нет такого поручения с тележкой.'
    }
    return cartStartProblem(room, state, actor, decision, event.senderId, now)
}

export function ownsCartTask(
    state: NpcAiActorState,
    requesterId: string,
    cartId: string
): boolean {
    return (
        state.cartTask?.requesterId === requesterId &&
        state.cartTask.cartId === cartId
    )
}

function cartStartProblem(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    decision: CartDecision,
    requesterId: string,
    now: number
): string | undefined {
    const cart = visibleCart(room, actor, decision.cartId)
    if (
        cart === undefined ||
        cart.carrierId !== undefined ||
        actor.cart !== undefined
    ) {
        return 'Свободной тележки с таким именем сейчас не видно.'
    }
    const navigation = room.navigationFor(actor)
    if (
        !canReachCartSide(actor, cart, navigation, 'front') &&
        findCartFrontApproach(actor, cart, navigation) === undefined
    ) {
        return 'К ручкам тележки сейчас не пройти.'
    }
    if (
        room.getCharacter(requesterId)?.alive !== true ||
        actor.isActionLocked(now)
    ) {
        return 'Сейчас я не могу взяться за это поручение.'
    }
    return decision.mode === 'deliver'
        ? npcGuideTargetError(
              room,
              actor,
              state.config.role,
              decision.destinationKey ?? ''
          )
        : undefined
}

export function beginNpcCart(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    decision: CartDecision,
    now: number
): string {
    const requesterId = state.task?.requesterId
    if (
        requesterId == null ||
        state.token === undefined ||
        actor.creatureType !== 'humanoid'
    ) {
        return 'Поручение с тележкой недоступно.'
    }
    if (decision.mode === 'stop') {
        if (!ownsCartTask(state, requesterId, decision.cartId)) {
            return 'У нас нет такого поручения с тележкой.'
        }
        stopNpcCart(state)
        return 'stopped'
    }
    const cart = visibleCart(room, actor, decision.cartId)
    if (cart === undefined || cart.carrierId !== undefined) {
        return 'Тележка недоступна.'
    }
    const goal =
        decision.destinationKey !== null
            ? resolveNpcGuideGoal(room, actor, decision.destinationKey)
            : undefined
    if (decision.destinationKey !== null && goal === undefined) {
        return 'Место доставки недоступно.'
    }
    state.cartTask = {
        cartId: cart.id,
        requesterId,
        mode: decision.mode,
        goal,
        attached: undefined,
        lastPosition: { ...actor.position },
        lastLocationId: actor.locationId,
        lastProgressAt: now,
        planAt: now,
        destination: undefined,
    }
    return 'active'
}
