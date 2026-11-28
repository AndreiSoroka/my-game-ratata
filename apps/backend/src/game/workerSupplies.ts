import { resolveAdventureNpc } from './adventureNpc'
import type { AdventureActionResult } from './adventureTrading'
import type { GameCharacter } from './character'
import type { CityEconomyService } from './cityEconomy'
import type { NavigationService } from './navigation'

export const supplyMerchantId = 'npc_merchant_1'
export const fieldSupplyItems = {
    lumberjack: ['wood', 'brushwood'],
    miner: ['stone', 'iron_ore'],
} as const
export type FieldSupplierJob = keyof typeof fieldSupplyItems
export type FieldWorkMaterial = 'wood' | 'stone' | 'iron_ore'

export function createWorkerDelivery(
    economy: () => CityEconomyService,
    allowed: (actor: GameCharacter) => boolean
) {
    return (
        actor: GameCharacter,
        merchant: GameCharacter | undefined,
        navigation: NavigationService,
        now: number
    ) =>
        allowed(actor)
            ? deliverFieldSupplies(economy(), actor, merchant, navigation, now)
            : {
                  accepted: false,
                  error: 'Работа приостановлена до завершения обращения за помощью.',
                  events: [],
              }
}

function deliverFieldSupplies(
    economy: CityEconomyService,
    actor: GameCharacter,
    merchant: GameCharacter | undefined,
    navigation: NavigationService,
    now: number
): AdventureActionResult {
    const job = supplierJob(actor)
    if (
        job === undefined ||
        !actor.tags.has(`worker.city.${actor.locationId}`) ||
        merchant === undefined ||
        resolveAdventureNpc(
            actor,
            supplyMerchantId,
            [merchant],
            now,
            navigation
        ) === undefined
    ) {
        return {
            accepted: false,
            error: 'Для сдачи припасов нужен живой городской торговец рядом.',
            events: [],
        }
    }
    const accepted = economy.depositSupplies(actor, job, now)
    return {
        accepted,
        error: accepted ? null : 'Нет припасов для городского склада.',
        events: [],
    }
}

function supplierJob(actor: GameCharacter): FieldSupplierJob | undefined {
    return actor.tags.has('worker.lumberjack')
        ? 'lumberjack'
        : actor.tags.has('worker.miner')
          ? 'miner'
          : undefined
}
