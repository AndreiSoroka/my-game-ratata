import {
    cartInteractionSide,
    type CharacterSnapshot,
    CHEST_FOOTPRINT_SIZE,
    CHEST_INTERACTION_RANGE,
    chestInteractionDistance,
    type Vector2,
    type WorldChestSnapshot,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'

import { tGame } from '@/shared/lib/i18n'

import { ashChestActions } from './ashActions'
import { corpseSharesGrave } from './graveInteractions'
import type { InteractionAction, InteractionTarget } from './nearbyInteractionActions'

export function chestActions(
    snapshot: WorldSnapshot,
    player: CharacterSnapshot,
    isVisible: (position: Vector2) => boolean = () => true
): InteractionAction[] {
    if (!player.alive) return []
    const chest = snapshot.chests
        .filter((item) => isVisible(item.position))
        .map((item) => ({
            item,
            distance: chestInteractionDistance(player.position, item.position, item.bounds),
        }))
        .filter((candidate) => candidate.distance <= CHEST_INTERACTION_RANGE)
        .sort((a, b) => a.distance - b.distance)[0]?.item
    return chest
        ? [
              ...(!chest.ashOnly
                  ? [
                        {
                            id: `chest:${chest.id}`,
                            label:
                                chest.kind === 'corpse'
                                    ? tGame('game.world.searchBody', {
                                          name:
                                              chest.title?.replace(/^Тело: /, '') ??
                                              tGame('game.world.bodyLower'),
                                      })
                                    : chest.kind === 'barrel'
                                      ? tGame('game.world.openBarrel')
                                      : tGame('game.world.openChest'),
                            command: { type: 'open_chest' as const, chestId: chest.id },
                        },
                    ]
                  : []),
              ...ashChestActions(player, chest),
          ]
        : []
}

function cartActions(player: CharacterSnapshot, cart: WorldChestSnapshot): InteractionAction[] {
    const side = cart.facing && cartInteractionSide(player.position, cart.position, cart.facing)
    const driving = cart.carrierId === player.id
    const cargoHint = cart.carrierId
        ? tGame('game.world.cartHitched')
        : side !== 'rear'
          ? tGame('game.world.cartApproachRear')
          : undefined
    const controlHint = driving
        ? undefined
        : cart.carrierId
          ? tGame('game.world.cartHitched')
          : player.creatureType !== 'humanoid'
            ? tGame('game.world.cartHumanoidOnly')
            : side !== 'front'
              ? tGame('game.world.cartApproachFront')
              : undefined
    return [
        {
            id: 'cart-items',
            label: tGame('game.world.cartItems'),
            disabled: cargoHint !== undefined,
            hint: cargoHint,
            command: { type: 'open_chest', chestId: cart.id },
        },
        {
            id: 'cart-control',
            label: tGame(driving ? 'game.world.cartRelease' : 'game.world.cartTake'),
            disabled: controlHint !== undefined,
            hint: controlHint,
            command: {
                type: 'cart_control',
                cartId: cart.id,
                action: driving ? 'detach' : 'attach',
            },
        },
    ]
}

export function chestTargets(
    snapshot: WorldSnapshot,
    player: CharacterSnapshot
): (InteractionTarget & { range: number })[] {
    return snapshot.chests
        .filter(
            (chest) =>
                !(snapshot.graves ?? []).some((grave) => corpseSharesGrave(chest, grave, player))
        )
        .map((chest) => ({
            key: `chest:${chest.id}`,
            name:
                chest.kind === 'cart'
                    ? tGame('game.world.cart')
                    : (chest.title ?? tGame('game.world.chest')),
            position: chest.position,
            range: CHEST_INTERACTION_RANGE,
            bounds: chest.bounds ?? {
                x: chest.position.x - CHEST_FOOTPRINT_SIZE / 2,
                y: chest.position.y - CHEST_FOOTPRINT_SIZE / 2,
                width: CHEST_FOOTPRINT_SIZE,
                height: CHEST_FOOTPRINT_SIZE,
            },
            actions:
                chest.kind === 'cart'
                    ? cartActions(player, chest)
                    : chestActions({ ...snapshot, chests: [chest] }, player),
        }))
}
