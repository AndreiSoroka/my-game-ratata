import {
    authoredPhrase,
    type ExchangeClientMessage,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { ExchangeResult } from './exchange'
import { rejectExchange } from './exchangeFeedback'
import type { ExchangeEnvironment, ExchangeSession } from './exchangeState'
import { updateExchangeOffer } from './exchangeTransactions'

export function declineExchange(
    session: ExchangeSession,
    actor: GameCharacter,
    message: Extract<ExchangeClientMessage, { type: 'exchange_decline' }>
): ExchangeResult {
    if (session.status !== 'active' || session.revision !== message.revision) {
        return rejectExchange('exchange.staleOffer')
    }
    const index = session.actorIds[0] === actor.id ? 0 : 1
    const phrase =
        message.reasonCode === undefined
            ? { text: message.reason }
            : authoredPhrase(`exchange.${message.reasonCode}`)
    session.offers[index].accepted = false
    session.offers[index].refusal = {
        id: JSON.stringify([
            session.id,
            index,
            session.revision,
            message.reasonCode ?? message.reason,
        ]),
        reason: phrase.text,
        ...('textMessage' in phrase
            ? { reasonMessage: phrase.textMessage }
            : {}),
    }
    session.notice = `${actor.nickname}: ${phrase.text}`
    delete session.noticeMessage
    return { accepted: true, error: null }
}

export function proposeExchange(
    session: ExchangeSession,
    actor: GameCharacter,
    message: Extract<ExchangeClientMessage, { type: 'exchange_offer' }>,
    env: ExchangeEnvironment,
    now: number
): ExchangeResult {
    const index = session.actorIds[0] === actor.id ? 0 : 1
    const offer = session.offers[index]
    const requestId = message.requestId ?? ''
    const key = `${actor.id}:${requestId}`
    const fingerprint = JSON.stringify([
        message.revision,
        message.items,
        message.gold,
    ])
    const previous = session.requests.get(key)
    if (previous !== undefined) {
        return previous.fingerprint === fingerprint
            ? previous.result
            : rejectExchange('exchange.requestReused')
    }
    const result =
        session.status === 'active' && message.revision === offer.revision
            ? updateExchangeOffer(session, actor, message, env, now)
            : rejectExchange('exchange.staleOwnOffer')
    session.offers[index].lastRequestId = requestId
    if (result.error !== null) {
        session.offers[index].requestError = result.error
    } else {
        delete session.offers[index].requestError
    }
    if (result.errorMessage === undefined) {
        delete session.offers[index].requestErrorMessage
    } else {
        session.offers[index].requestErrorMessage = result.errorMessage
    }
    session.requests.set(key, { fingerprint, result })
    while (session.requests.size > 64) {
        const oldest = session.requests.keys().next().value
        if (oldest !== undefined) {
            session.requests.delete(oldest)
        }
    }
    return result
}
