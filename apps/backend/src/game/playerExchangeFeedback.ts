import type { ExchangeClientMessage } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { ExchangeService } from './exchange'

/** Run the exchange command and return errors that need a separate player notice. */
export function handleExchange(
    service: ExchangeService,
    actor: GameCharacter,
    message: ExchangeClientMessage,
    now: number
): string | undefined {
    const result = service.handle(actor, message, now)
    if (result.accepted) {
        return undefined
    }
    if (
        message.type === 'exchange_offer' &&
        message.requestId !== undefined &&
        result.error !== null
    ) {
        const exchange = service.snapshot(actor.id)
        if (
            exchange?.status === 'active' &&
            exchange.id === message.exchangeId &&
            exchange.own.lastRequestId === message.requestId &&
            exchange.own.requestError === result.error
        ) {
            return undefined
        }
    }
    return result.error ?? 'Обмен недоступен.'
}
