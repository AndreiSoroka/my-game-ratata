import type { GameEventPayload } from '@my-game-ratata/contracts'

import { scenarioEventReason } from './scenarioFeedback'
import type { ScenarioOutcome } from './scenarioNavigation'
import type { ScenarioRuntime } from './scenarioState'

export function retryOutcome(run: ScenarioRuntime): ScenarioOutcome {
    return run.step.lastFailure === undefined
        ? { state: 'waiting' }
        : { state: 'blocked', reason: run.step.lastFailure }
}

export function retryScenarioAction(
    run: ScenarioRuntime,
    key: Parameters<typeof scenarioEventReason>[0],
    result: { events: GameEventPayload[]; error: string | null }
): ScenarioOutcome {
    run.step.lastFailure = scenarioEventReason(key, result.events, result.error)
    return retryOutcome(run)
}
