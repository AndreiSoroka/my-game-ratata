import type { GameCharacter } from '../game/character'
import {
    kaplyaSafetyActive,
    visibleKaplyaThreat,
} from '../game/companionSafety'
import { isNpcIdle } from '../game/idleNpcSpacing'
import { npcLootIntention } from '../game/npcLootPolicy'
import { isConversationOnly, npcCanOfferService } from '../game/npcRoster'
import { NPC_OBSERVATION_RADIUS } from '../game/queries'
import type { GameRoom } from '../game/room'
import { canOfferHerbalismInConversation } from '../game/roomHerbalism'
import { isNpcLootDecision, npcAiDecisionError } from './actions'
import type { NpcAiObservation } from './observationTypes'
import type { NpcAiActorState } from './runtimeState'
import type { NpcReplyProblem } from './turnInformation'
import type { NpcAiReply } from './types'

export function npcRoleProblem(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    reply: NpcAiReply,
    now: number
): NpcReplyProblem | undefined {
    return (
        serviceOfferProblem(room, state, actor, reply, now) ??
        physicalRoleProblem(room, state, actor, reply, now) ??
        personalLootProblem(room, state, actor, reply)
    )
}

function personalLootProblem(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    { decision }: NpcAiReply
): NpcReplyProblem | undefined {
    if (
        decision !== null &&
        decision.type !== 'cancel_equipment' &&
        isNpcLootDecision(decision) &&
        npcPersonalLootBusy(room, state, actor)
    ) {
        return problem(
            'loot_busy',
            'Займись своими вещами в свободную минуту после текущего дела.'
        )
    }
    return undefined
}

function npcPersonalLootBusy(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter
): boolean {
    return (
        state.dialogue !== undefined ||
        state.task?.requesterId != null ||
        room.scenarios.busy(actor.id) ||
        room.social.exchanges.isPaused(actor.id)
    )
}

export function observeNpcLootCommands(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    observation: NpcAiObservation,
    now: number
): void {
    const intentions = observation.capabilities?.intentions
    if (
        intentions === undefined ||
        isConversationOnly(state.config.role, state.config.mode)
    ) {
        return
    }
    if (observation.self.equipmentChange !== undefined) {
        if (
            npcAiDecisionError(actor, state.config.role, {
                type: 'cancel_equipment',
            }) === undefined
        ) {
            intentions.push('cancel_equipment')
        }
        return
    }
    const action =
        npcPersonalLootBusy(room, state, actor) || !isNpcIdle(actor, now)
            ? undefined
            : npcLootIntention(actor)
    if (
        action !== undefined &&
        npcAiDecisionError(actor, state.config.role, action) === undefined &&
        room.findVisibleTarget(actor, NPC_OBSERVATION_RADIUS, now) === undefined
    ) {
        observation.self.lootAction = action
        intentions.push('inventory_action')
    }
}

function serviceOfferProblem(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    reply: NpcAiReply,
    now: number
): NpcReplyProblem | undefined {
    if (
        reply.offerService != null &&
        (state.config.role !== 'advisor' ||
            state.dialogue === undefined ||
            state.dialogue.system === true ||
            !npcCanOfferService(actor.id, reply.offerService) ||
            room.getCharacter(state.dialogue.senderId)?.controllerKind !==
                'network_player' ||
            (reply.offerService === 'herbalism' &&
                !canOfferHerbalismInConversation(
                    room,
                    actor,
                    state.dialogue,
                    now
                )))
    ) {
        return problem(
            'service_unavailable',
            'Эта услуга недоступна в текущем разговоре.'
        )
    }
    return undefined
}

function takesWorldAction(reply: NpcAiReply): boolean {
    const decision = reply.decision?.type
    return (
        reply.companionOrder != null ||
        reply.taskAcceptance === 'accept' ||
        reply.taskAcceptance === 'replace' ||
        (decision !== undefined && decision !== 'speak' && decision !== 'wait')
    )
}

function physicalRoleProblem(
    room: GameRoom,
    state: NpcAiActorState,
    actor: GameCharacter,
    reply: NpcAiReply,
    now: number
): NpcReplyProblem | undefined {
    const changesWorld = takesWorldAction(reply)
    if (
        isConversationOnly(state.config.role, state.config.mode) &&
        (changesWorld || state.dialogue === undefined)
    ) {
        return problem(
            'dialogue_only',
            'Здесь доступен только ответ текущему собеседнику и предложение разрешённой услуги.'
        )
    }
    if (
        changesWorld &&
        actor.id === 'npc_magic_slime_1' &&
        (kaplyaSafetyActive(actor) ||
            visibleKaplyaThreat(actor, room, now) !== undefined)
    ) {
        return problem(
            'companion_safety',
            'Капля сейчас уходит от опасности или возвращается домой.'
        )
    }
    return undefined
}

function problem(code: string, detail: string): NpcReplyProblem {
    return { code: 'command_unavailable', reason: { code, detail } }
}
