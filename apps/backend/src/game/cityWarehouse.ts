import type { ItemId, MarketItemId } from '@my-game-ratata/contracts'

import {
    CITY_COMMODITIES,
    type CityState,
    depositStockSupply,
    recordWarehouseDelivery,
} from './cityEconomyStock'
import {
    consumeInventoryItems,
    type InventoryCosts,
    type InventoryItemInstance,
} from './inventory'
import { availableItemQuantity } from './rewardReservations'

export function cityWarehouseAccess(
    cityFor: (id: string) => CityState | undefined
) {
    function hasMaterials(
        cityId: string,
        costs: InventoryCosts,
        reserve: InventoryCosts = {}
    ): boolean {
        const city = cityFor(cityId)
        return (
            city !== undefined &&
            Object.entries(costs).every(([key, cost]) => {
                const itemId = key as ItemId
                return (
                    availableItemQuantity(city.inventory, itemId) >=
                    cost + (reserve[itemId] ?? 0)
                )
            })
        )
    }

    return {
        hasMaterials,
        consumeMaterials: (
            cityId: string,
            costs: InventoryCosts,
            now: number,
            reserve?: InventoryCosts
        ): boolean => {
            const city = cityFor(cityId)
            if (
                city === undefined ||
                !hasMaterials(cityId, costs, reserve) ||
                !consumeInventoryItems(city.inventory, costs)
            ) {
                return false
            }
            city.revision += 1
            for (const { itemId } of CITY_COMMODITIES) {
                const quantity = costs[itemId] ?? 0
                if (quantity > 0) {
                    city.history.push({
                        at: now,
                        itemId,
                        quantity,
                        kind: 'consumption',
                    })
                }
            }
            return true
        },
        depositMaterials: (
            cityId: string,
            source: InventoryItemInstance[],
            itemId: MarketItemId,
            now: number
        ): boolean => {
            const city = cityFor(cityId)
            return (
                city !== undefined &&
                depositStockSupply(source, city, itemId, now)
            )
        },
        recordDelivery: (
            cityId: string,
            itemId: ItemId,
            quantity: number,
            now: number
        ): void => {
            const city = cityFor(cityId)
            if (city !== undefined) {
                recordWarehouseDelivery(city, itemId, quantity, now)
            }
        },
    }
}
