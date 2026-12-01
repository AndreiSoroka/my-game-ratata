import {
    type AuthoredPhrase,
    authoredPhrase,
    type GuildQuestDefinition,
    type LocalizedMessage,
    type QuestRewardMode,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { ContractSlots } from './contractSlots'
import {
    type GuildRewardEnvironment,
    type GuildRewardPromise,
    type NegotiatedWorkerReward,
    reserveWorkerReward,
} from './guildRewards'
import { createGuildParticipants, type GuildJob } from './guildRules'
import {
    acceptWorkerJob,
    type GuildNotice,
    type WorkerGuildGateway,
} from './guildWorkerRequests'

export interface GuildAcceptance {
    key: string
    id: string
    definition: GuildQuestDefinition
    leader: string
    members: Set<string>
    characters: Map<string, GameCharacter>
    rewardMode: QuestRewardMode
    now: number
    terms?: NegotiatedWorkerReward | undefined
    issuerId?: string | undefined
    rewards?: GuildRewardEnvironment | undefined
    workers?: WorkerGuildGateway | undefined
    slots: ContractSlots
    reporter?: GameCharacter | undefined
}

export interface GuildAcceptanceResult {
    instanceId?: string
    notice: string
    noticeMessage?: LocalizedMessage
}

export function acceptanceNotice(notice: GuildNotice): GuildAcceptanceResult {
    return typeof notice === 'string'
        ? { notice }
        : { notice: notice.text, noticeMessage: notice.textMessage }
}

function reserve(
    input: GuildAcceptance
): GuildRewardPromise | AuthoredPhrase | undefined {
    if (input.definition.workRequest === undefined) {
        return undefined
    }
    if (input.rewards === undefined) {
        return authoredPhrase('guild.notice.fundUnavailable')
    }
    return reserveWorkerReward(
        input.rewards.funding,
        input.id,
        input.definition,
        input.characters,
        input.terms
    )
}

function createJob(
    input: GuildAcceptance,
    reward?: GuildRewardPromise
): GuildJob {
    const issuer = reward?.issuer ?? input.characters.get(input.issuerId ?? '')
    return {
        acceptedBy: input.leader,
        completed: false,
        definition: {
            ...structuredClone(input.definition),
            rewardGold: reward?.gold ?? input.definition.rewardGold,
        },
        rewardMode: input.rewardMode,
        id: input.id,
        ...(issuer === undefined
            ? {}
            : { issuerId: issuer.id, issuerName: issuer.nickname }),
        ...(reward === undefined ? {} : { reward }),
        participants: createGuildParticipants(input.members, input.characters),
        progress: 0,
        visited: new Set(),
    }
}

/** Reserve every promised asset before claiming the world incident. */
export function acceptGuildJob(input: GuildAcceptance): GuildJob | GuildNotice {
    const { id, definition, characters, rewards, workers, key, members, now } =
        input
    const reward = reserve(input)
    if (reward !== undefined && 'textMessage' in reward) {
        return reward
    }
    const error = acceptWorkerJob(
        workers,
        definition,
        key,
        members,
        characters,
        now
    )
    if (error !== null) {
        rewards?.funding.reservations.release(id)
        return error
    }
    if (!input.slots.claim(key, id)) {
        rewards?.funding.reservations.release(id)
        if (definition.workRequest !== undefined) {
            workers?.abandon(definition.id, key, now)
        }
        return authoredPhrase('guild.notice.alreadyAccepted')
    }
    return input.reporter === undefined
        ? createJob(input, reward)
        : acceptAndReport(input, reward, input.reporter)
}

function acceptAndReport(
    input: GuildAcceptance,
    reward: GuildRewardPromise | undefined,
    reporter: GameCharacter
): GuildJob | GuildNotice {
    const { workers, definition, key, now, slots, id, rewards } = input
    const error = workers?.report(definition.id, key, reporter, now)
    if (error === null) {
        return createJob(input, reward)
    }
    workers?.abandon(definition.id, key, now)
    rewards?.funding.reservations.release(id)
    slots.release(id)
    return error ?? authoredPhrase('guild.notice.requestUnavailable')
}
