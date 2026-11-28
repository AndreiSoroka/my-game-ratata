import type {
    CartClientMessage,
    ChestClientMessage,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { executeContainerCommand } from './containerCommands'
import type { WorldLocations } from './worldLocations'

export function createRoomCartActions(world: () => WorldLocations) {
    return {
        handle: (
            actor: GameCharacter,
            message: CartClientMessage,
            now: number
        ) =>
            world()
                .get(actor.locationId)
                .inventory.carts.handle(actor, message, now),
    }
}

export function createRoomChestActions(world: () => WorldLocations) {
    return {
        handleResult: (
            actor: GameCharacter,
            message: ChestClientMessage,
            now: number
        ) =>
            executeContainerCommand(
                world().get(actor.locationId).inventory.containers,
                actor,
                message,
                now
            ),
        handle: (
            actor: GameCharacter,
            message: ChestClientMessage,
            now: number
        ) =>
            world()
                .get(actor.locationId)
                .inventory.containers.handle(actor, message, now),
        snapshot: (actor: GameCharacter, now: number) =>
            world()
                .get(actor.locationId)
                .inventory.containers.snapshot(actor, now),
    }
}
