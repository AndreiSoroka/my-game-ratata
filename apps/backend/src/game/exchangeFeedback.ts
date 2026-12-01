import {
    type AuthoredPhrase,
    authoredPhrase,
    type AuthoredTextKey,
} from '@my-game-ratata/contracts'

import type { ExchangeResult } from './exchange'
import {
    type ExchangeEnvironment,
    type ExchangeSession,
    resumeExchangeActors,
} from './exchangeState'

type ExchangeFeedbackKey = Extract<AuthoredTextKey, `exchange.${string}`>

export function rejectExchange(key: ExchangeFeedbackKey): ExchangeResult {
    const { text, textMessage } = authoredPhrase(key)
    return { accepted: false, error: text, errorMessage: textMessage }
}

export function closeExchange(
    session: ExchangeSession,
    env: ExchangeEnvironment,
    status: 'completed' | 'cancelled',
    key: ExchangeFeedbackKey
): void {
    if (session.status === 'completed' || session.status === 'cancelled') {
        return
    }
    session.status = status
    setExchangeNotice(session, authoredPhrase(key))
    resumeExchangeActors(session, env)
}

export function setExchangeNotice(
    session: ExchangeSession,
    notice: AuthoredPhrase
): void {
    session.notice = notice.text
    session.noticeMessage = notice.textMessage
}
