import {
    type AdventureDialogue,
    type AdventureTradeItemId,
    authoredMessage,
    authoredRussian,
    DEBUG_MERCHANT_ID,
    type GameEventPayload,
    HERBALIST_MERCHANT_ID,
    ITEM_DEFINITIONS,
    itemIds,
    MARKET_MAX_TRADE_QUANTITY,
    type MarketClientMessage,
    type MarketRow,
    type MarketSnapshot,
    quoteMarketTrade,
} from '@my-game-ratata/contracts'

import { adventureNpcRoles, npcMarketItemAllowed } from './adventureContent'
import { resolveAdventureNpc } from './adventureNpc'
import { repairAdventureItems } from './adventureRepairs'
import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import type { CityEconomyService } from './cityEconomy'
import { cityTradeRefusal } from './crimeRules'
import { addInventoryItems, createItemInstance } from './inventory'
import { resetMartyrStreak } from './martyr'
import type { NavigationService } from './navigation'
import { setAuthoredNotice, setNotice } from './notices'
import { parkCart } from './worldCart'

export { repairSnapshot } from './adventureRepairs'

export interface AdventureActionResult {
    accepted: boolean
    error: string | null
    events: GameEventPayload[]
}

const marketRestriction: Readonly<Record<string, string>> = {
    [HERBALIST_MERCHANT_ID]: 'Травница покупает только лечебные травы.',
    [DEBUG_MERCHANT_ID]: 'Мегаторговец только выдаёт вещи.',
}

const debugMarketRows: MarketRow[] = itemIds.map((itemId) => ({
    itemId,
    label: ITEM_DEFINITIONS[itemId].name,
    stock: MARKET_MAX_TRADE_QUANTITY,
    capacity: MARKET_MAX_TRADE_QUANTITY,
    target: MARKET_MAX_TRADE_QUANTITY,
    basePrice: 0,
    fixedPrice: true,
    buyPrice: 0,
    sellPrice: null,
    consumptionPer10Minutes: 0,
    deliveredLast10Minutes: 0,
    consumedLast10Minutes: 0,
}))

function marketItemRefusal(
    npcId: string,
    { itemId, side }: Extract<MarketClientMessage, { type: 'market_trade' }>
): string | undefined {
    if (!npcMarketItemAllowed(npcId, itemId, side)) {
        return marketRestriction[npcId] ?? 'Кузнец продаёт только снаряжение.'
    }
    return undefined
}
export function refreshTradeDialogue(
    actor: GameCharacter,
    dialogue: AdventureDialogue | null,
    cityReason?: string
): void {
    if (dialogue === null) {
        return
    }
    const reason = dialogue.canTrade
        ? (cityReason ?? cityTradeRefusal(actor))
        : undefined
    if (reason === undefined) {
        delete dialogue.tradeBlockedReason
        delete dialogue.tradeBlockedReasonMessage
    } else {
        dialogue.tradeBlockedReason = reason
        const translation = tradeRefusalMessage(reason)
        if (translation === undefined) {
            delete dialogue.tradeBlockedReasonMessage
        } else {
            dialogue.tradeBlockedReasonMessage = translation
        }
    }
}

function tradeRefusalMessage(text: string) {
    for (const key of ['trade.bellSilent', 'trade.blacklisted'] as const) {
        if (authoredRussian(key) === text) {
            return authoredMessage(key)
        }
    }
    return undefined
}
/** Identity-scoped receipts prevent replay from charging or transferring twice. */
export class AdventureTrading {
    private readonly receipts = new Map<
        string,
        Map<string, { signature: string; result: AdventureActionResult }>
    >()
    public constructor(
        private readonly economy: CityEconomyService,
        private readonly cityRefusal: (
            actor: GameCharacter
        ) => string | undefined = () => undefined,
        private readonly debugMerchant = false
    ) {}
    private nextLegacyTrade = 1

    public isDebugMerchant(npcId: string | undefined): boolean {
        return this.debugMerchant && npcId === DEBUG_MERCHANT_ID
    }

    private canTrade(npcId: string): boolean {
        return npcId === DEBUG_MERCHANT_ID
            ? this.debugMerchant
            : adventureNpcRoles[npcId]?.trade === true
    }

    public snapshot(
        locationId: string,
        npcId: string | undefined,
        now: number
    ): MarketSnapshot | undefined {
        return this.isDebugMerchant(npcId)
            ? {
                  cityId: locationId,
                  cityName: 'Мегаторговец',
                  source: 'debug',
                  revision: 0,
                  rows: debugMarketRows,
              }
            : this.economy.snapshot(locationId, now)
    }

    public legacy(
        actor: GameCharacter,
        state: PlayerAdventure,
        itemId: AdventureTradeItemId,
        locationNPCs: GameCharacter[],
        navigation: NavigationService | undefined,
        now: number
    ): GameEventPayload[] {
        const price = this.snapshot(
            actor.locationId,
            state.dialogue?.npcId,
            now
        )?.rows.find((row) => row.itemId === itemId)?.buyPrice
        if (price === undefined || price === null) {
            setAuthoredNotice(state, 'notice.outOfStock')
            return []
        }
        return this.handle(
            actor,
            state,
            {
                type: 'market_trade',
                npcId: state.dialogue?.npcId ?? '',
                side: 'buy',
                itemId,
                quantity: 1,
                expectedTotal: price,
                requestId: `legacy-${String(this.nextLegacyTrade++)}`,
            },
            locationNPCs,
            navigation,
            now
        ).events
    }
    public forget(actorId: string): void {
        this.receipts.delete(actorId)
    }
    public handle(
        actor: GameCharacter,
        state: PlayerAdventure,
        message: MarketClientMessage,
        characters: GameCharacter[],
        navigation: NavigationService | undefined,
        now: number
    ): AdventureActionResult {
        const signature = JSON.stringify(message)
        let receipts = this.receipts.get(actor.id)
        if (receipts === undefined) {
            receipts = new Map()
            this.receipts.set(actor.id, receipts)
        }
        const previous = receipts.get(message.requestId)
        if (previous !== undefined) {
            return previous.signature === signature
                ? { ...previous.result, events: [] }
                : rejected('Этот номер запроса уже использован.')
        }
        const result = this.perform(
            actor,
            state,
            message,
            characters,
            navigation,
            now
        )
        receipts.set(message.requestId, { signature, result })
        if (result.accepted) {
            parkCart(actor)
        }
        if (result.error !== null) {
            setNotice(state, result.error, tradeRefusalMessage(result.error))
        } else if (message.type === 'repair_items') {
            setAuthoredNotice(state, 'trade.repaired', {
                total: message.expectedTotal,
            })
        } else {
            setAuthoredNotice(state, `trade.${message.side}`, {
                item: ITEM_DEFINITIONS[message.itemId].name,
                quantity: message.quantity,
                total: message.expectedTotal,
            })
        }
        return result
    }
    private perform(
        actor: GameCharacter,
        state: PlayerAdventure,
        message: MarketClientMessage,
        characters: GameCharacter[],
        navigation: NavigationService | undefined,
        now: number
    ): AdventureActionResult {
        const debugMerchant = this.isDebugMerchant(message.npcId)
        const refusal =
            (debugMerchant ? undefined : this.cityRefusal(actor)) ??
            cityTradeRefusal(actor)
        if (refusal !== undefined) {
            return rejected(refusal)
        }
        const npc = resolveAdventureNpc(
            actor,
            message.npcId,
            characters,
            now,
            navigation
        )
        if (npc === undefined) {
            return rejected('Подойди к живому мастеру или торговцу.')
        }
        if (message.type === 'repair_items') {
            if (adventureNpcRoles[npc.id]?.repair !== true) {
                return rejected('Этот собеседник не ремонтирует вещи.')
            }
            return {
                ...repairAdventureItems(actor, state, message),
                events: [],
            }
        }
        if (!this.canTrade(npc.id)) {
            return rejected('Этот собеседник не торгует.')
        }
        const restriction = marketItemRefusal(npc.id, message)
        if (restriction !== undefined) {
            return rejected(restriction)
        }
        const outcome = debugMerchant
            ? takeDebugItem(actor, message)
            : this.economy.trade(actor, state, message, now)
        return {
            ...outcome,
            events: purchaseEvents(actor, message, outcome.accepted),
        }
    }
}

function purchaseEvents(
    actor: GameCharacter,
    { side, itemId }: Extract<MarketClientMessage, { type: 'market_trade' }>,
    accepted: boolean
): GameEventPayload[] {
    return accepted && side === 'buy'
        ? [{ kind: 'item_pickup', actorId: actor.id, itemId }]
        : []
}

function takeDebugItem(
    actor: GameCharacter,
    message: Extract<MarketClientMessage, { type: 'market_trade' }>
) {
    const row = debugMarketRows.find(({ itemId }) => itemId === message.itemId)
    if (
        row === undefined ||
        quoteMarketTrade(row, message.side, message.quantity) === null
    ) {
        return rejected('Товар или количество недоступны.')
    }
    if (message.expectedTotal !== row.buyPrice) {
        return rejected('Цена изменилась. Проверь новое предложение.')
    }
    if (
        !addInventoryItems(actor.inventory, [
            createItemInstance(message.itemId, message.quantity),
        ])
    ) {
        return rejected('В рюкзаке нет места.')
    }
    resetMartyrStreak(actor)
    return { accepted: true, error: null }
}

function rejected(error: string): AdventureActionResult {
    return { accepted: false, error, events: [] }
}
