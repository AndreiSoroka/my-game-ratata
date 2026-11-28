import {
    cartApproachPoint,
    type CharacterFacing,
    type Vector2,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { findActorPath } from './doorNavigation'
import type { NavigationService } from './navigation'
import { canReachCartSide } from './worldCart'

export function findCartFrontApproach(
    actor: GameCharacter,
    cart: { position: Vector2; facing: CharacterFacing },
    navigation: NavigationService
): Vector2 | undefined {
    return [0, -6, 6]
        .map((offset) =>
            cartApproachPoint(cart.position, cart.facing, 'front', offset)
        )
        .find((position) => {
            const clamped = navigation.clampWorld(position)
            return (
                clamped.x === position.x &&
                clamped.y === position.y &&
                canReachCartSide({ position }, cart, navigation, 'front') &&
                findActorPath(navigation, actor, position).length > 0
            )
        })
}
