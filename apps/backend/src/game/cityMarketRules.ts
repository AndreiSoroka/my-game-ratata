import {
    authoredPhrase,
    type AuthoredTextKey,
    type MarketCatalogItemId,
    type MarketClientMessage,
    type MarketRow,
    quoteMarketTradeBreakdown,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import type { MarketResult } from './cityEconomy'
import { knowsHerbalism } from './herbalism'
import type { QuestFunding } from './questFunding'
import { availableGold } from './rewardReservations'
import { canPerformSkillAction } from './skillProgression'

export function marketTradeRefusal(
    actor: GameCharacter,
    itemId: MarketCatalogItemId,
    now: number
): AuthoredTextKey | undefined {
    if (!canPerformSkillAction(actor, now)) {
        return 'trade.unavailable'
    }
    return itemId === 'herbs' && !knowsHerbalism(actor)
        ? 'trade.herbKnowledgeRequired'
        : undefined
}

export function rejected(key: AuthoredTextKey): MarketResult {
    const { text, textMessage } = authoredPhrase(key)
    return { accepted: false, error: text, errorMessage: textMessage }
}

export function prepareTrade(
    wallet: PlayerAdventure,
    message: Extract<MarketClientMessage, { type: 'market_trade' }>,
    row: MarketRow,
    funding: QuestFunding,
    cityId: string
): { total: number; creditTax: () => void } | AuthoredTextKey {
    const quote = quoteMarketTradeBreakdown(row, message.side, message.quantity)
    if (quote === null) {
        return message.side === 'buy'
            ? 'trade.quantityUnavailable'
            : 'trade.cityDemandTooLow'
    }
    const { total } = quote
    if (total !== message.expectedTotal) {
        return 'trade.priceChanged'
    }
    if (message.side === 'buy' && availableGold(wallet) < total) {
        return 'trade.notEnoughGold'
    }
    if (message.side === 'sell' && !Number.isSafeInteger(wallet.gold + total)) {
        return 'trade.walletFull'
    }
    const creditTax = funding.tradeTaxCredit(cityId, quote.tax)
    return creditTax === undefined
        ? 'trade.taxUnavailable'
        : { total, creditTax }
}

export function marketCapacity(side: 'buy' | 'sell'): number | undefined {
    return side === 'buy' ? undefined : Infinity
}
