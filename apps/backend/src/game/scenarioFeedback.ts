import {
    type AuthoredPhrase,
    authoredPhrase,
    type AuthoredTextKey,
    type GameEventPayload,
    type LocalizedMessage,
} from '@my-game-ratata/contracts'

type ScenarioFeedbackKey = Extract<AuthoredTextKey, `scenario.${string}`>

export function scenarioReason(
    key: ScenarioFeedbackKey,
    detail?: string | null
): AuthoredPhrase {
    const phrase = authoredPhrase(key)
    return detail == null ? phrase : { ...phrase, text: detail }
}

export function scenarioEventReason(
    key: ScenarioFeedbackKey,
    events: readonly GameEventPayload[],
    detail?: string | null
): AuthoredPhrase {
    const notice = events.find((event) => event.kind === 'notice')
    if (notice?.text !== undefined && notice.textMessage !== undefined) {
        return { text: notice.text, textMessage: notice.textMessage }
    }
    return scenarioReason(key, detail ?? notice?.text)
}

export function projectScenarioReason(
    target: { reason: string | null; reasonMessage?: LocalizedMessage },
    reason?: AuthoredPhrase
): void {
    target.reason = reason?.text ?? null
    if (reason === undefined) {
        delete target.reasonMessage
    } else {
        target.reasonMessage = reason.textMessage
    }
}
