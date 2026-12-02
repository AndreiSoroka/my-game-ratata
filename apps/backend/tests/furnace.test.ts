import {
    CENTER_LOCATION_ID,
    FURNACE_DURATION_MS,
    type FurnaceClientMessage,
    type FurnaceFuel,
    type FurnaceInput,
    INVENTORY_CAPACITY,
    type ItemId,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { AdventureService } from '../src/game/adventure'
import { ArtisanController } from '../src/game/artisanController'
import { GameCharacter } from '../src/game/character'
import {
    cancelCharacterControl,
    snapshotControl,
} from '../src/game/characterControl'
import {
    addInventoryItems,
    countInventoryItem,
    createItemInstance,
    equipDirect,
    type InventoryItemInstance,
} from '../src/game/inventory'
import { parseClientMessage } from '../src/game/messages'
import { NavigationService } from '../src/game/navigation'
import { RewardReservations } from '../src/game/rewardReservations'
import type { GameRoom } from '../src/game/room'
import { releaseScenarioInput } from '../src/game/scenarioInput'
import type { WorldObjectDefinition } from '../src/game/worldObjectData'
import { required } from './containerTestHelpers'

const city = CENTER_LOCATION_ID
const furnaceId = `${city}:furnace:smithy`
const site: WorldObjectDefinition = {
    id: furnaceId,
    kind: 'furnace',
    name: 'Печь',
    text: '',
    locationId: city,
    bounds: { x: 104, y: 80, width: 32, height: 16 },
}
const front = { x: 120, y: 112 }
const ore = { kind: 'ore' } as const

describe('shared furnace', () => {
    it('parses only bounded identifiers, a selected fuel and a usable input kind', () => {
        const start = startCommand('melt')
        expect(parseClientMessage(JSON.stringify(start))).toEqual({
            message: start,
        })
        const collect = collectCommand('take')
        expect(parseClientMessage(JSON.stringify(collect))).toEqual({
            message: collect,
        })
        for (const malformed of [
            { ...start, fuel: 'coal' },
            { ...start, fuel: undefined },
            { ...start, input: { kind: 'item', instanceId: '' } },
            { ...start, input: { kind: 'stone' } },
            { ...start, requestId: '' },
        ]) {
            expect(
                parseClientMessage(JSON.stringify(malformed)).message
            ).toBeUndefined()
        }
    })

    it('consumes one ore and the selected fuel only once, then automatically collects exactly at 30 seconds', () => {
        const f = setup()
        for (const actor of [f.player, f.other]) {
            add(actor.inventory, { iron_ore: 2, wood: 5, brushwood: 31 })
        }
        const start = startCommand('first', ore, 'wood')
        expect(f.send(f.player, start).accepted).toBe(true)
        expect(f.send(f.player, start).accepted).toBe(true)
        expect(f.send(f.player, { ...start, fuel: 'brushwood' }).accepted).toBe(
            false
        )
        expect(f.send(f.other, start).accepted).toBe(false)
        expect(
            f.stock(f.player.inventory, 'iron_ore', 'wood', 'brushwood')
        ).toEqual([1, 0, 30])
        expect(
            f.stock(f.other.inventory, 'iron_ore', 'wood', 'brushwood')
        ).toEqual([2, 5, 31])
        expect(f.state()).toEqual({
            status: 'working',
            readyAt: FURNACE_DURATION_MS,
        })
        expect(snapshotControl(f.player).furnace).toEqual({
            id: furnaceId,
            readyAt: FURNACE_DURATION_MS,
        })
        expect(snapshotControl(f.other).furnace).toBeUndefined()
        releaseScenarioInput(f.player, false)
        f.advance(FURNACE_DURATION_MS - 1)
        expect(f.stock(f.player.inventory, 'scrap')).toEqual([0])
        expect(snapshotControl(f.player).furnace).toBeDefined()
        f.advance(FURNACE_DURATION_MS)
        expect(f.stock(f.player.inventory, 'scrap')).toEqual([1])
        expect(f.state()).toEqual({ status: 'idle' })
        expect(snapshotControl(f.player).furnace).toBeUndefined()
        expect(f.send(f.player, start).accepted).toBe(true)
        expect(
            f.stock(f.player.inventory, 'scrap', 'iron_ore', 'brushwood')
        ).toEqual([1, 1, 30])
    })
})

describe('furnace equipment salvage', () => {
    it('melts only the exact, unequipped, unreserved metal item and permits a broken sword', () => {
        const f = setup()
        const target = createItemInstance('old_sword')
        target.durability = 0
        const otherSword = createItemInstance('old_sword')
        const equipped = createItemInstance('axe')
        const stoneAxe = createItemInstance('stone_axe')
        const foreign = createItemInstance('simple_sword')
        f.player.inventory.push(target, otherSword, stoneAxe)
        f.other.inventory.push(foreign)
        equipDirect(f.player.equipment, equipped)
        add(f.player.inventory, { brushwood: 29 })
        const melt = (selected: InventoryItemInstance, requestId: string) =>
            f.send(
                f.player,
                startCommand(
                    requestId,
                    { kind: 'item', instanceId: selected.instanceId },
                    'brushwood'
                )
            )
        const before = structuredClone(f.player.inventory)
        expect(melt(target, 'missing-fuel').accepted).toBe(false)
        expect(f.player.inventory).toEqual(before)
        add(f.player.inventory, { brushwood: 1 })
        const promises = new RewardReservations()
        expect(
            promises.reserve(
                'promise',
                {
                    inventory: f.player.inventory,
                    wallet: f.service.walletFor(f.player.id),
                },
                0,
                [{ instanceId: target.instanceId, quantity: 1 }]
            )
        ).toBe(true)
        for (const candidate of [target, equipped, stoneAxe, foreign]) {
            expect(melt(candidate, candidate.instanceId).accepted).toBe(false)
        }
        expect(f.stock(f.player.inventory, 'brushwood')).toEqual([30])
        promises.release('promise')
        expect(melt(target, 'exact').accepted).toBe(true)
        expect(f.player.inventory).toEqual([otherSword, stoneAxe])
        expect(f.player.equipment.weapon).toBe(equipped)
        f.advance(FURNACE_DURATION_MS)
        expect(f.stock(f.player.inventory, 'scrap')).toEqual([1])
    })

    it.each(['old_sword', 'simple_sword'] as const)(
        'melts an intact %s with five logs and one brushwood',
        (itemId) => {
            const f = setup()
            const sword = createItemInstance(itemId)
            f.player.inventory.push(sword)
            add(f.player.inventory, { wood: 5, brushwood: 1 })

            const start = startCommand('sword', {
                kind: 'item',
                instanceId: sword.instanceId,
            })
            expect(f.send(f.player, start).accepted).toBe(true)
            expect(f.player.inventory).toEqual([])

            f.advance(FURNACE_DURATION_MS)
            expect(f.stock(f.player.inventory, 'scrap')).toEqual([1])
        }
    )
})

describe('furnace attendance and public iron', () => {
    it.each([
        'movement',
        'travel',
        'death',
        'disconnect',
        'cancel',
        'full bag',
    ] as const)(
        'leaves the output in the shared furnace after %s',
        (condition) => {
            const f = setup()
            add(f.player.inventory, { iron_ore: 1, wood: 5, brushwood: 1 })
            expect(f.send(f.player, startCommand('melt')).accepted).toBe(true)
            switch (condition) {
                case 'movement':
                    f.player.position.x += 1
                    break
                case 'travel':
                    f.player.locationId = 'map-2-1'
                    break
                case 'death':
                    f.player.alive = false
                    break
                case 'disconnect':
                    f.player.connected = false
                    break
                case 'cancel':
                    cancelCharacterControl(f.player)
                    break
                case 'full bag':
                    add(f.player.inventory, { food: INVENTORY_CAPACITY })
                    break
            }
            f.advance(FURNACE_DURATION_MS)
            expect(f.state()).toEqual({ status: 'ready' })
            expect(f.stock(f.player.inventory, 'scrap')).toEqual([0])
            expect(snapshotControl(f.player).furnace).toBeUndefined()
            add(f.other.inventory, { wood: 5, brushwood: 1, iron_ore: 1 })
            expect(
                f.send(f.other, startCommand('must-collect-first')).accepted
            ).toBe(false)
            expect(
                f.stock(f.other.inventory, 'iron_ore', 'wood', 'brushwood')
            ).toEqual([1, 5, 1])
            const collect = collectCommand('pick')
            expect(f.send(f.other, collect).accepted).toBe(true)
            expect(f.send(f.other, collect).accepted).toBe(true)
            expect(f.stock(f.other.inventory, 'scrap')).toEqual([1])
            expect(f.send(f.other, collectCommand('not-twice')).accepted).toBe(
                false
            )
            expect(f.state()).toEqual({ status: 'idle' })
        }
    )

    it('accepts the physical furnace only from inside its smithy', () => {
        const f = setup()
        add(f.player.inventory, { iron_ore: 1, wood: 5, brushwood: 1 })
        const start = startCommand('forged-id')
        expect(
            f.send(f.player, { ...start, furnaceId: 'somewhere' }).accepted
        ).toBe(false)
        f.player.position = { x: 120, y: 58 }
        expect(f.send(f.player, startCommand('outside')).accepted).toBe(false)
        expect(
            f.stock(f.player.inventory, 'iron_ore', 'wood', 'brushwood')
        ).toEqual([1, 5, 1])
        expect(f.state()).toEqual({ status: 'idle' })
    })
})

describe('shared furnace work by the smith', () => {
    it('leaves abandoned player iron until it can fund a valid batch, and observes both reserve floors', () => {
        const f = setup()
        add(f.player.inventory, { iron_ore: 1, wood: 5, brushwood: 1 })
        f.send(f.player, startCommand('abandon'))
        cancelCharacterControl(f.player)
        f.advance(FURNACE_DURATION_MS)
        const warehouse = f.warehouse()
        const oldIron = countInventoryItem(warehouse, 'scrap')
        add(warehouse, { iron_ore: 1, wood: 9, brushwood: 7 }, Infinity)
        expect(
            f.service.furnace.startSmith(
                f.smith,
                site,
                f.navigation,
                FURNACE_DURATION_MS
            )
        ).toBe(false)
        expect(f.state()).toEqual({ status: 'ready' })
        expect(
            f.stock(warehouse, 'scrap', 'iron_ore', 'wood', 'brushwood')
        ).toEqual([oldIron, 1, 15, 13])
        add(warehouse, { wood: 2 }, Infinity)
        expect(
            f.service.furnace.startSmith(
                f.smith,
                site,
                f.navigation,
                FURNACE_DURATION_MS
            )
        ).toBe(true)
        expect(
            f.stock(warehouse, 'scrap', 'iron_ore', 'wood', 'brushwood')
        ).toEqual([oldIron + 1, 0, 12, 12])
        f.advance(FURNACE_DURATION_MS * 2)
        expect(f.state()).toEqual({ status: 'idle' })
        expect(f.stock(warehouse, 'scrap')).toEqual([oldIron + 2])
        expect(f.smith.inventory).toEqual([])
    })

    it('uses the ordinary smith controller at the furnace, verifies the iron threshold and deposits without a cap', () => {
        const f = setup()
        const warehouse = f.warehouse()
        add(warehouse, { iron_ore: 2, wood: 6, brushwood: 36 }, Infinity)
        const controller = new ArtisanController()
        controller.update(f.smith, f.room, 0)
        expect(f.state()).toEqual({ status: 'idle' })
        expect(f.stock(warehouse, 'wood', 'brushwood', 'iron_ore')).toEqual([
            12, 42, 2,
        ])
        add(warehouse, { wood: 5 }, Infinity)
        const startedAt = 2000
        controller.update(f.smith, f.room, startedAt)
        expect(f.state()).toEqual({
            status: 'working',
            readyAt: startedAt + FURNACE_DURATION_MS,
        })
        expect(f.stock(warehouse, 'wood', 'brushwood', 'iron_ore')).toEqual([
            12, 41, 1,
        ])
        add(warehouse, { scrap: 12 }, Infinity)
        f.advance(startedAt + FURNACE_DURATION_MS)
        expect(f.stock(warehouse, 'scrap')).toEqual([16])
        add(warehouse, { wood: 5, brushwood: 1 }, Infinity)
        expect(
            f.service.furnace.startSmith(
                f.smith,
                site,
                f.navigation,
                startedAt + FURNACE_DURATION_MS
            )
        ).toBe(false)
        expect(f.stock(warehouse, 'iron_ore')).toEqual([1])
    })
})

function setup() {
    const navigation = new NavigationService({
        id: city,
        width: 20,
        height: 20,
        tileWidth: 16,
        tileHeight: 16,
        solid: Array<boolean>(400).fill(false),
        solidLayerNames: [],
        buildings: [
            {
                id: 'smithy',
                name: 'Кузница',
                kind: 'smithy',
                bounds: { x: 88, y: 64, width: 80, height: 80 },
                entry: { x: 128, y: 143 },
                interior: front,
            },
        ],
    })
    const service = new AdventureService({
        now: () => 0,
        resourceNodes: [],
        worldObjects: [site],
    })
    const player = character('smith-client')
    const other = character('other-client')
    const smith = character('npc_smith_1', 'scripted')
    const characters = [player, other, smith]
    const room = {
        adventureForWorkers: () => service,
        navigationFor: () => navigation,
    } as unknown as GameRoom
    return {
        player,
        other,
        smith,
        service,
        navigation,
        room,
        warehouse: () => required(service.economy.questInventory(city)),
        stock: (items: InventoryItemInstance[], ...ids: ItemId[]) =>
            ids.map((id) => countInventoryItem(items, id)),
        state: () =>
            service
                .snapshot(player.id, city, player)
                .worldObjects?.find((object) => object.id === furnaceId)
                ?.furnace,
        send: (actor: GameCharacter, message: FurnaceClientMessage) =>
            service.handleResult(actor, message, characters, navigation, 0),
        advance: (now: number) =>
            service.update(
                now,
                () => navigation,
                characters,
                () => []
            ),
    }
}

function character(
    id: string,
    controllerKind: 'network_player' | 'scripted' = 'network_player'
) {
    return new GameCharacter({
        id,
        nickname: id,
        archetype: 'human',
        locationId: city,
        spawnPosition: front,
        controllerKind,
        spawnedAt: 0,
    })
}

function add(
    inventory: InventoryItemInstance[],
    quantities: Partial<Record<ItemId, number>>,
    capacity?: number
) {
    const items = Object.entries(quantities).map(([id, quantity]) =>
        createItemInstance(id as ItemId, quantity)
    )
    expect(addInventoryItems(inventory, items, capacity)).toBe(true)
}

function startCommand(
    requestId: string,
    input: FurnaceInput = ore,
    fuel: FurnaceFuel = 'wood'
) {
    return { type: 'furnace_start', furnaceId, requestId, input, fuel } as const
}

function collectCommand(requestId: string) {
    return { type: 'furnace_collect', furnaceId, requestId } as const
}
