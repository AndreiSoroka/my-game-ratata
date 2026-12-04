import {
    cartInteractionSide,
    type CharacterSnapshot,
    CHEST_FOOTPRINT_SIZE,
    CHEST_INTERACTION_RANGE,
    chestInteractionDistance,
    isStorageKind,
    SLIME_FEEDING_RANGE,
    type Vector2,
    type WorldChestSnapshot,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'

import { containerLabel, containerOwnerName } from '@/entities/items'
import { tGame } from '@/shared/lib/i18n'

import { ashChestActions } from './ashActions'
import { corpseSharesGrave } from './graveInteractions'
import { interactionDistance } from './interactionTargets'
import type { InteractionAction, InteractionTarget } from './nearbyInteractionActions'

const storageOpenLabels = {
    barrel: 'game.world.openBarrel',
    crate: 'game.world.openCrate',
    dresser: 'game.world.openDresser',
    jar: 'game.world.openJar',
    tub: 'game.world.openTub',
} as const

export function chestActions(
    snapshot: WorldSnapshot,
    player: CharacterSnapshot,
    isVisible: (position: Vector2) => boolean = () => true
): InteractionAction[] {
    if (!player.alive) return []
    const candidate = snapshot.chests
        .filter((item) => isVisible(item.position))
        .map((item) => ({
            item,
            distance: chestInteractionDistance(player.position, item.position, item.bounds),
            canEat:
                player.canStartSlimeMeal &&
                item.edible &&
                interactionDistance(player, item) <= SLIME_FEEDING_RANGE,
        }))
        .filter(({ distance, canEat }) => distance <= CHEST_INTERACTION_RANGE || canEat)
        .sort((a, b) => a.distance - b.distance)[0]
    if (!candidate) return []
    const { item: chest, canEat, distance } = candidate
    const actions: InteractionAction[] = []
    if (canEat) {
        actions.push({
            id: `slime-eat:${chest.id}`,
            label: tGame('game.world.devourCorpse'),
            danger: true,
            command: { type: 'slime_eat', targetKind: 'corpse', targetId: chest.id },
        })
    }
    if (distance > CHEST_INTERACTION_RANGE) return actions
    if (!chest.ashOnly && !chest.mealOnly) {
        const ownerName = chest.kind === 'corpse' ? containerOwnerName(chest) : undefined
        actions.push({
            id: `chest:${chest.id}`,
            label:
                chest.kind === 'corpse'
                    ? ownerName === undefined
                        ? tGame('game.world.searchUnnamedBody')
                        : tGame('game.world.searchBody', { name: ownerName })
                    : isStorageKind(chest.kind)
                      ? tGame(storageOpenLabels[chest.kind])
                      : tGame('game.world.openChest'),
            command: { type: 'open_chest', chestId: chest.id },
        })
    }
    return [...actions, ...ashChestActions(player, chest)]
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
            name: containerLabel(chest),
            position: chest.position,
            range:
                chest.edible && player.canStartSlimeMeal
                    ? SLIME_FEEDING_RANGE
                    : CHEST_INTERACTION_RANGE,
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
