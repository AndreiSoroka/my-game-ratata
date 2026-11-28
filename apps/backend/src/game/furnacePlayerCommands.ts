import {
    type AuthoredTextKey,
    FURNACE_FUEL_OPTIONS,
    FURNACE_ITEM_IDS,
    type FurnaceFuel,
    type FurnaceInput,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { AdventureActionResult } from './adventureTrading'
import type { GameCharacter } from './character'
import { consumeInventoryItems } from './inventory'
import { setAuthoredNotice } from './notices'
import { reservedInventoryQuantity } from './rewardReservations'

export function consumePlayerFurnaceMaterials(
    actor: GameCharacter,
    input: FurnaceInput,
    selectedFuel: FurnaceFuel
): boolean {
    const fuel = FURNACE_FUEL_OPTIONS[selectedFuel]
    if (input.kind === 'ore') {
        return consumeInventoryItems(actor.inventory, { iron_ore: 1, ...fuel })
    }
    const found = actor.inventory.find(
        (item) =>
            item.instanceId === input.instanceId &&
            FURNACE_ITEM_IDS.some((id) => id === item.itemId)
    )
    if (
        found === undefined ||
        reservedInventoryQuantity(actor.inventory, found.instanceId) !== 0 ||
        !consumeInventoryItems(actor.inventory, fuel)
    ) {
        return false
    }
    actor.inventory.splice(actor.inventory.indexOf(found), 1)
    return true
}

export function acceptFurnaceCommand(
    state: PlayerAdventure,
    key: AuthoredTextKey
): AdventureActionResult {
    setAuthoredNotice(state, key)
    return { accepted: true, error: null, events: [] }
}

export function rejectFurnaceCommand(
    state: PlayerAdventure,
    key: AuthoredTextKey
): AdventureActionResult {
    return { accepted: false, error: setAuthoredNotice(state, key), events: [] }
}
