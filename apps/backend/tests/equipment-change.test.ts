import {
    type GameEventPayload,
    INVENTORY_CAPACITY,
    type ItemId,
    WORLD_SOUND_RADII,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { observeCombatEvents } from '../src/game/combatEventObservation'
import { advanceEquipmentChange } from '../src/game/equipmentChange'
import { createItemInstance } from '../src/game/inventory'
import { applyPlayerMessage } from '../src/game/playerMessages'
import { RewardReservations } from '../src/game/rewardReservations'
import { WorldInventory } from '../src/game/worldInventory'
import { chestHero, chestNavigation, now } from './chestTestHelpers'

function fixture() {
    const navigation = chestNavigation()
    const inventory = new WorldInventory(navigation)
    const actor = chestHero('wearer')
    const equip = (itemId: ItemId, at = now) => {
        const item = createItemInstance(itemId)
        actor.inventory.push(item)
        return { item, result: equipItem(item.instanceId, at) }
    }
    const equipItem = (itemInstanceId: string, at: number) =>
        inventory.handleInventoryAction(
            actor,
            { type: 'inventory_action', action: 'equip', itemInstanceId },
            at
        )
    return { actor, navigation, inventory, equip, equipItem }
}

it.each([
    ['body', 'chainmail', 3000],
    ['boots', 'boots', 2000],
    ['weapon', 'old_sword', 1000],
    ['light', 'lantern', 1000],
] as const)(
    'uses the same deadline to equip and unequip %s',
    (slot, itemId, duration) => {
        const { actor, inventory, equip, equipItem } = fixture()
        const { item, result } = equip(itemId)
        expect(result.accepted).toBe(true)
        const state = actor.snapshot(now).equipmentChange
        expect(state).toMatchObject({
            action: 'equip',
            slot,
            itemId,
            startedAt: now,
            completesAt: now + duration,
        })
        expect(actor.snapshot(now, false).equipmentChange).toBeUndefined()
        expect(equipItem(item.instanceId, now + 1).accepted).toBe(false)
        expect(actor.snapshot(now + 1).equipmentChange?.id).toBe(state?.id)
        expect(advanceEquipmentChange(actor, now + duration - 1)).toEqual([])
        expect(actor.inventory).toEqual([item])
        expect(actor.equipment[slot]).toBeUndefined()

        expect(advanceEquipmentChange(actor, now + duration)).toContainEqual(
            expect.objectContaining({ kind: 'item_equip', itemId })
        )
        expect(actor.equipment[slot]).toBe(item)
        expect(actor.inventory).toEqual([])
        expect(advanceEquipmentChange(actor, now + duration)).toEqual([])

        const unequipAt = now + duration + 1
        expect(
            inventory.handleInventoryAction(
                actor,
                { type: 'equipment_action', action: 'unequip', slot },
                unequipAt
            ).accepted
        ).toBe(true)
        expect(actor.snapshot(unequipAt).equipmentChange).toMatchObject({
            action: 'unequip',
            completesAt: unequipAt + duration,
        })
        advanceEquipmentChange(actor, unequipAt + duration - 1)
        expect(actor.equipment[slot]).toBe(item)
        advanceEquipmentChange(actor, unequipAt + duration)
        expect(actor.inventory).toEqual([item])
        expect(actor.equipment[slot]).toBeUndefined()
    }
)

it('replaces armor in one operation after six seconds with a full bag', () => {
    const { actor, inventory, equipItem } = fixture()
    const previous = createItemInstance('padded_armor')
    const next = createItemInstance('chainmail')
    previous.durability = 37
    next.durability = 93
    actor.equipment.body = previous
    actor.inventory = [
        next,
        ...Array.from({ length: INVENTORY_CAPACITY - 1 }, () =>
            createItemInstance('bone')
        ),
    ]
    expect(
        inventory.handleInventoryAction(
            actor,
            { type: 'equipment_action', action: 'unequip', slot: 'body' },
            now
        ).accepted
    ).toBe(false)
    expect(equipItem(next.instanceId, now).accepted).toBe(true)
    expect(actor.snapshot(now).equipmentChange).toMatchObject({
        action: 'swap',
        completesAt: now + 6000,
    })
    advanceEquipmentChange(actor, now + 3000)
    advanceEquipmentChange(actor, now + 5999)
    expect(actor.equipment.body).toBe(previous)
    expect(actor.inventory).toContain(next)
    advanceEquipmentChange(actor, now + 6000)
    expect(actor.equipment.body).toBe(next)
    expect(next.durability).toBe(93)
    expect(actor.inventory).toHaveLength(INVENTORY_CAPACITY)
    expect(actor.inventory).toContain(previous)
    expect(previous.durability).toBe(37)
    expect(actor.inventory).not.toContain(next)

    actor.applyDamage(actor.hp, now + 6001)
    inventory.dropLootForDeaths(
        [{ kind: 'death', targetId: actor.id }],
        () => actor
    )
    const lootAt = actor.reviveUntil
    inventory.finalizeDeath(actor, lootAt)
    const corpse = inventory
        .snapshotChests(lootAt)
        .find(({ kind }) => kind === 'corpse')
    if (corpse === undefined) {
        throw new Error('Expected the equipped character’s corpse')
    }
    const looter = chestHero('looter', corpse.position)
    inventory.openChestById(looter, corpse.id, lootAt)
    inventory.containers.handle(
        looter,
        {
            type: 'take_chest_item',
            chestId: corpse.id,
            itemInstanceId: next.instanceId,
        },
        lootAt
    )
    expect(looter.inventory).toEqual([next])
})

it.each([
    'cancel',
    'damage',
    'death',
    'stun',
    'location',
    'offline',
    'missing item',
] as const)('preserves existing armor when interrupted by %s', (cause) => {
    const { actor, inventory, equip } = fixture()
    const previous = createItemInstance('padded_armor')
    actor.equipment.body = previous
    const { result } = equip('chainmail')
    expect(result.accepted).toBe(true)
    const interruptedAt = now + 5999
    if (cause === 'cancel') {
        expect(
            inventory.handleInventoryAction(
                actor,
                { type: 'cancel_equipment' },
                interruptedAt
            ).accepted
        ).toBe(true)
    } else if (cause === 'damage' || cause === 'death') {
        actor.applyDamage(cause === 'damage' ? 1 : actor.hp, interruptedAt)
    } else if (cause === 'stun') {
        actor.stunUntil = now + 6100
    } else if (cause === 'location') {
        actor.locationId = 'map-0-0'
    } else if (cause === 'offline') {
        actor.tags.add('offline')
    } else {
        actor.inventory.pop()
    }
    advanceEquipmentChange(actor, now + 6000)
    expect(actor.equipment.body).toBe(previous)
    expect(actor.snapshot(now + 6000).equipmentChange).toBeUndefined()
})

it.each(['skeleton', 'fat_zombie', 'slime'] as const)(
    'checks equipment and food capabilities for %s at the shared boundary',
    (archetype) => {
        const inventory = new WorldInventory(chestNavigation())
        const actor = new GameCharacter({
            id: archetype,
            nickname: archetype,
            archetype,
            controllerKind: 'network_player',
            spawnPosition: { x: 88, y: 72 },
        })
        actor.hp -= 5
        const hp = actor.hp
        const food = createItemInstance('food')
        const sword = createItemInstance('old_sword')
        actor.inventory.push(food, sword)
        const events = inventory.applyInventoryAction(
            actor,
            'eat',
            food.instanceId,
            now
        )
        expect(actor.hp).toBe(archetype === 'slime' ? actor.maxHp : hp)
        expect(events).toHaveLength(archetype === 'slime' ? 1 : 0)
        expect(actor.inventory.includes(food)).toBe(archetype !== 'slime')
        expect(
            inventory.handleInventoryAction(
                actor,
                {
                    type: 'inventory_action',
                    action: 'equip',
                    itemInstanceId: sword.instanceId,
                },
                now
            ).accepted
        ).toBe(archetype !== 'slime')
        if (archetype === 'slime') {
            expect(actor.inventory).toEqual([sword])
        }
    }
)

it('revalidates a newly reserved item before committing the change', () => {
    const { actor, equip } = fixture()
    const { item, result } = equip('old_sword')
    expect(result.accepted).toBe(true)
    const reservations = new RewardReservations()
    expect(
        reservations.reserve(
            'reward',
            { inventory: actor.inventory, wallet: { gold: 0 } },
            0,
            [{ instanceId: item.instanceId, quantity: 1 }]
        )
    ).toBe(true)
    expect(advanceEquipmentChange(actor, now + 1000)).toMatchObject([
        {
            kind: 'equipment_change',
            phase: 'interrupted',
            audienceIds: [actor.id],
        },
    ])
    expect(actor.inventory).toContain(item)
    expect(actor.equipment.weapon).toBeUndefined()
    expect(reservations.valid('reward')).toBe(true)
})

it.each([
    { type: 'move_input', axis: { x: 1, y: 0 } },
    { type: 'move_to', target: { x: 128, y: 72 } },
] as const)('interrupts a pending equip on $type', (message) => {
    const { actor, navigation, inventory, equip } = fixture()
    const { result } = equip('old_sword')
    expect(result.accepted).toBe(true)
    const events: GameEventPayload[] = []
    applyPlayerMessage({
        characters: new Map([[actor.id, actor]]),
        connections: new Map(),
        message,
        navigation,
        player: actor,
        requestAttack: () => undefined,
        sendEvents: (batch) => events.push(...batch),
        now: now + 500,
        worldInventory: inventory,
    })
    expect(events).toContainEqual(
        expect.objectContaining({
            kind: 'equipment_change',
            phase: 'interrupted',
        })
    )
    expect(advanceEquipmentChange(actor, now + 1000)).toEqual([])
    expect(actor.equipment.weapon).toBeUndefined()
})

it('projects equipment sound only within range and cancellation only to the owner', () => {
    const { actor, equip, inventory, navigation } = fixture()
    const { result } = equip('chainmail')
    const listener = chestHero('listener', {
        x: actor.position.x + 16,
        y: actor.position.y,
    })
    const observe = (events: GameEventPayload[], observer = listener) =>
        observeCombatEvents(events, {
            observer,
            navigation,
            getCharacter: (id) =>
                [actor, listener].find((character) => character.id === id),
            now,
        })
    expect(observe(result.events)).toMatchObject([
        { audioCue: { effect: 'equip_cloth' } },
    ])
    expect(observe(result.events)[0]?.itemId).toBeUndefined()
    listener.position.x = actor.position.x + WORLD_SOUND_RADII.equip_cloth
    expect(observe(result.events)).toEqual([])

    const cancelled = inventory.handleInventoryAction(
        actor,
        { type: 'cancel_equipment' },
        now + 500
    )
    expect(observe(cancelled.events)).toEqual([])
    expect(observe(cancelled.events, actor)).toMatchObject([
        { phase: 'interrupted' },
    ])
})
