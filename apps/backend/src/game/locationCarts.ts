import type { CartClientMessage } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { ChestContainers } from './chestContainers'
import type { NavigationService } from './navigation'
import { handleCartControl, type WorldCart } from './worldCart'
import type { WorldChest } from './worldChest'

export class LocationCarts {
    public constructor(
        private readonly chests: Map<string, WorldChest>,
        private readonly containers: ChestContainers,
        private readonly navigation: NavigationService
    ) {}

    public handle(
        actor: GameCharacter,
        message: CartClientMessage,
        now: number
    ) {
        const cart = this.chests.get(message.cartId)
        const result = handleCartControl(
            actor,
            cart?.kind === 'cart' ? cart : undefined,
            message.action,
            this.navigation,
            now,
            this.containers.invalidate
        )
        if (result.accepted && message.action === 'attach') {
            this.containers.close(actor.id)
        }
        return result
    }

    public register(cart: WorldCart): boolean {
        if (this.chests.has(cart.id)) {
            return false
        }
        this.containers.register(cart)
        return true
    }

    public remove(cart: WorldCart): void {
        if (this.chests.get(cart.id) === cart) {
            this.containers.invalidate(cart.id)
            this.chests.delete(cart.id)
        }
    }
}
