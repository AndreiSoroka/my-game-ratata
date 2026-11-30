import type { MarketCatalogItemId, MarketSide } from '@my-game-ratata/contracts'

export interface MarketTradeSelection {
    side: MarketSide
    itemId: MarketCatalogItemId
    quantity: number
    expectedTotal: number
}
