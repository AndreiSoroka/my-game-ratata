import {
    type GameEventPayload,
    type InventoryActionKind,
    ITEM_DEFINITIONS,
    type Vector2,
    type WorldChestSnapshot,
    type WorldItemSnapshot,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { ChestContainers } from './chestContainers'
import {
    chestHasLineOfSight,
    createWorldChests,
    findNearestChest,
    revealChestContents,
} from './chestInteraction'
import { invalidateWeaponAction } from './combatState'
import type { CorpseWallet } from './corpseWallet'
import {
    equipInventoryItem,
    type InventoryItemInstance,
    removeInventoryItem,
    unequipItem,
} from './inventory'
import { LocationCarts } from './locationCarts'
import { resetMartyrStreak } from './martyr'
import type { NavigationService } from './navigation'
import { canPerformSkillAction } from './skillProgression'
import { recordVitalityRecovery } from './vitalityPractice'
import { parkCart } from './worldCart'
import { isFixedLootContainer, type WorldChest } from './worldChest'
import { snapshotWorldContainers } from './worldContainerSnapshot'
import { WorldDeathLoot } from './worldDeathLoot'
import { dropPosition, healFood, isPointInZones } from './worldInventoryHelpers'
import {
    type LooseWorldItem,
    pickupWorldItem,
    snapshotWorldItem,
} from './worldPickup'
import { withWorldSound } from './worldSound'

export class WorldInventory {
    public readonly carts: LocationCarts
    public readonly containers: ChestContainers
    public readonly deathLoot: WorldDeathLoot
    private readonly chests: Map<string, WorldChest>
    private readonly looseItems = new Map<string, LooseWorldItem>()
    private nextLooseItemIndex = 1

    public constructor(
        private readonly navigation: NavigationService,
        private readonly locationId = navigation.grid.id,
        wallet?: CorpseWallet,
        random: () => number = Math.random
    ) {
        this.chests = createWorldChests(navigation, locationId, random)
        this.deathLoot = new WorldDeathLoot(locationId, this.chests, wallet)
        this.containers = new ChestContainers(
            this.chests,
            navigation,
            locationId,
            wallet,
            this.deathLoot.returns
        )
        this.carts = new LocationCarts(this.chests, this.containers, navigation)
    }

    public applyInventoryAction(
        player: GameCharacter,
        action: InventoryActionKind,
        itemInstanceId: string,
        now = Date.now()
    ): GameEventPayload[] {
        if (!canPerformSkillAction(player, now)) {
            return []
        }
        switch (action) {
            case 'eat':
                return this.eatInventoryItem(player, itemInstanceId, now)
            case 'equip':
                return this.equipInventoryItem(player, itemInstanceId, now)
            case 'drop':
                return this.dropInventoryItem(player, itemInstanceId)
            case 'stash':
                return this.stashInventoryItem(player, itemInstanceId)
        }
    }

    public pickupNearestItem(player: GameCharacter): GameEventPayload[] {
        return this.pickupItem(player)
    }

    public pickupItem(
        player: GameCharacter,
        worldItemId?: string,
        now = Date.now()
    ): GameEventPayload[] {
        return pickupWorldItem(
            player,
            this.looseItems,
            this.locationId,
            worldItemId,
            now,
            this.navigation
        )
    }

    public unequip(
        player: GameCharacter,
        slot: Parameters<typeof unequipItem>[2],
        now = Date.now()
    ): GameEventPayload[] {
        if (!canPerformSkillAction(player, now)) {
            return []
        }
        const item = unequipItem(player.inventory, player.equipment, slot)
        if (item !== undefined && slot === 'weapon') {
            invalidateWeaponAction(player, now)
        }

        if (item === undefined) {
            return []
        }
        parkCart(player)
        resetMartyrStreak(player)
        return [
            {
                actorId: player.id,
                itemId: item.itemId,
                kind: 'item_equip',
            },
        ]
    }

    public dropLootForDeaths(
        ...args: Parameters<WorldDeathLoot['resolve']>
    ): GameEventPayload[] {
        return this.deathLoot.resolve(...args)
    }

    public finalizeDeath(
        ...args: Parameters<WorldDeathLoot['finalize']>
    ): GameEventPayload[] {
        return this.deathLoot.finalize(...args)
    }

    public advanceCorpseReturns(now: number): GameEventPayload[] {
        return this.deathLoot.returns.advance(now, this.containers.invalidate)
    }

    public readonly corpseAwaitingReturn = (chestId: string) =>
        this.deathLoot.returns.hasPending(chestId)

    public openChestById(
        actor: GameCharacter,
        chestId: string,
        now = Date.now()
    ): GameEventPayload[] {
        return this.containers.handle(
            actor,
            { type: 'open_chest', chestId },
            now
        )
    }

    public openChestsHitBy(actor: GameCharacter): GameEventPayload[] {
        return [...this.chests.values()]
            .filter(
                (chest) =>
                    isFixedLootContainer(chest) &&
                    isPointInZones(chest.position, actor.attackZones) &&
                    chestHasLineOfSight(
                        actor.position,
                        chest.position,
                        this.navigation,
                        undefined,
                        chest.bounds
                    )
            )
            .flatMap((chest) => this.openChest(actor, chest))
    }

    public snapshotItems(): WorldItemSnapshot[] {
        return [...this.looseItems.values()].map(snapshotWorldItem)
    }

    public snapshotChests(
        now = Date.now(),
        observer?: GameCharacter
    ): WorldChestSnapshot[] {
        return snapshotWorldContainers(
            this.chests,
            this.deathLoot,
            this.navigation,
            now,
            observer?.locationId === this.locationId ? observer : undefined
        )
    }

    private eatInventoryItem(
        player: GameCharacter,
        itemInstanceId: string,
        now: number
    ): GameEventPayload[] {
        const item = player.inventory.find(
            (candidate) => candidate.instanceId === itemInstanceId
        )
        const healHp =
            item === undefined
                ? undefined
                : ITEM_DEFINITIONS[item.itemId].healHp

        if (
            item === undefined ||
            healHp === undefined ||
            player.hp >= player.maxHp
        ) {
            return []
        }

        if (
            removeInventoryItem(player.inventory, itemInstanceId) === undefined
        ) {
            return []
        }
        parkCart(player)
        resetMartyrStreak(player)
        const beforeHp = player.hp
        const restored = healFood(player, healHp)
        return [
            {
                actorId: player.id,
                amount: restored,
                itemId: item.itemId,
                kind: 'item_eat',
            },
            ...recordVitalityRecovery(player, player.hp - beforeHp, now),
        ]
    }

    private equipInventoryItem(
        player: GameCharacter,
        itemInstanceId: string,
        now: number
    ): GameEventPayload[] {
        const item = equipInventoryItem(
            player.inventory,
            player.equipment,
            itemInstanceId
        )

        if (item === undefined) {
            return []
        }
        parkCart(player)
        if (player.equipment.weapon?.instanceId === item.instanceId) {
            invalidateWeaponAction(player, now)
        }
        resetMartyrStreak(player)
        return [{ actorId: player.id, itemId: item.itemId, kind: 'item_equip' }]
    }

    private dropInventoryItem(
        player: GameCharacter,
        itemInstanceId: string
    ): GameEventPayload[] {
        const item = removeInventoryItem(player.inventory, itemInstanceId)

        if (item === undefined) {
            return []
        }

        parkCart(player)
        resetMartyrStreak(player)
        const position = this.dropItemNear(item, player.position)

        return [
            withWorldSound(
                { actorId: player.id, itemId: item.itemId, kind: 'item_drop' },
                'drop',
                this.locationId,
                position
            ),
        ]
    }

    private stashInventoryItem(
        player: GameCharacter,
        itemInstanceId: string
    ): GameEventPayload[] {
        const chest = findNearestChest(
            [...this.chests.values()].filter(isFixedLootContainer),
            player.position
        )
        return this.containers.stash(player, chest?.id, itemInstanceId)
    }

    private openChest(
        actor: GameCharacter,
        chest: WorldChest
    ): GameEventPayload[] {
        this.containers.invalidate(chest.id)
        return revealChestContents(actor, chest, (item, position) =>
            this.dropAtReachablePosition(item, position, actor.position)
        )
    }

    public dropItemNear(item: InventoryItemInstance, origin: Vector2): Vector2 {
        const position = dropPosition(origin, this.nextLooseItemIndex)
        return this.dropAtReachablePosition(item, position, origin)
    }

    private dropAtReachablePosition(
        item: InventoryItemInstance,
        position: Vector2,
        origin: Vector2
    ): Vector2 {
        const reachable =
            !this.navigation.isSolidTile(
                this.navigation.worldToTile(position)
            ) && this.navigation.hasLineOfSight(origin, position)
        const landed = reachable ? position : origin
        const id = `${this.locationId}:world_item_${String(this.nextLooseItemIndex)}`
        this.nextLooseItemIndex += 1
        this.looseItems.set(id, { id, item, position: landed })
        return landed
    }
}
