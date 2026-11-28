import {
    CITY_HERB_COLLECTOR_IDS,
    type ExchangeSnapshot,
    HERBALIST_MERCHANT_ID,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { ExchangeService } from './exchange'
import { knowsHerbalism } from './herbalism'
import { speechAvailable } from './socialSpeech'

export function isCityHerbCollector(actor: GameCharacter): boolean {
    return (
        CITY_HERB_COLLECTOR_IDS.includes(actor.id) &&
        actor.controllerKind !== 'network_player' &&
        actor.soul.controlSource !== 'human' &&
        speechAvailable(actor)
    )
}

export function usesHerbExchangePolicy(
    actor: GameCharacter,
    model: boolean
): boolean {
    return (
        isCityHerbCollector(actor) &&
        (!model || actor.id === HERBALIST_MERCHANT_ID)
    )
}

/** Consent from the collector applies to the exact ordinary exchange revision. */
export function advanceHerbExchange(
    collector: GameCharacter,
    exchanges: ExchangeService,
    getCharacter: (id: string) => GameCharacter | undefined,
    now: number
): void {
    const exchange = exchanges.snapshot(collector.id)
    const partner =
        exchange === null ? undefined : getCharacter(exchange.partnerId)
    if (exchange === null || partner?.controllerKind !== 'network_player') {
        return
    }
    const { id: exchangeId, revision } = exchange
    if (exchange.status === 'invited' && exchange.incoming) {
        exchanges.handle(
            collector,
            { type: 'exchange_answer', exchangeId, accept: true },
            now
        )
    } else if (hasPendingOffer(exchange)) {
        const reason = herbDonationRefusal(partner, exchange)
        exchanges.handle(
            collector,
            reason === undefined
                ? { type: 'exchange_accept', exchangeId, revision }
                : { type: 'exchange_decline', exchangeId, revision, reason },
            now
        )
    }
}

function hasPendingOffer({ status, own, other }: ExchangeSnapshot): boolean {
    return (
        status === 'active' &&
        !own.accepted &&
        own.refusal === undefined &&
        (other.items.length > 0 || other.gold > 0)
    )
}

function herbDonationRefusal(
    partner: GameCharacter,
    exchange: ExchangeSnapshot
): string | undefined {
    if (!knowsHerbalism(partner)) {
        return 'Сначала научись различать травы у Златы.'
    }
    return offersHerbs(exchange)
        ? undefined
        : 'Для городского запаса я приму лечебные травы.'
}

function offersHerbs({ own, other }: ExchangeSnapshot): boolean {
    return (
        other.gold === 0 &&
        own.gold === 0 &&
        own.items.length === 0 &&
        other.items.every(({ itemId }) => itemId === 'herbs')
    )
}
