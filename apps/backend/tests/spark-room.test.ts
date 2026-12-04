import { ABILITY_DEFINITIONS } from '@my-game-ratata/contracts'
import { afterEach, expect, it, vi } from 'vitest'

import { createItemInstance } from '../src/game/inventory'
import { NavigationService } from '../src/game/navigation'
import { setDeclaredHostility } from '../src/game/personalHostility'
import { GameRoom } from '../src/game/room'
import { roomTickMs } from '../src/game/roomLoop'
import { joinScenarioRoom } from './scenarioRoomHelpers'

let room: GameRoom | undefined

afterEach(() => {
    room?.stop()
    room = undefined
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

function setup() {
    vi.stubGlobal('Bun', { env: {} })
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    const navigation = new NavigationService({
        id: 'spark-room-test',
        width: 20,
        height: 20,
        tileWidth: 16,
        tileHeight: 16,
        solid: Array<boolean>(400).fill(false),
        solidLayerNames: [],
    })
    room = new GameRoom(navigation)
    room.start()
    const { actor, sent, send } = joinScenarioRoom(
        room,
        'Spark tester',
        'arcanist'
    )
    return {
        room,
        actor,
        send,
        events: () =>
            sent.flatMap((message) =>
                message.type === 'event' &&
                message.event.actorId === actor.id &&
                message.event.abilityId === 'spark'
                    ? [message.event]
                    : []
            ),
    }
}

function receipts(f: ReturnType<typeof setup>, id: string | undefined) {
    expect(id).toBeDefined()
    return f
        .events()
        .filter(({ actionId }) => actionId === id)
        .map(({ kind, phase }) => phase ?? kind)
}

it('preserves a due Spark when a second socket cast arrives between ticks', () => {
    const f = setup()
    const offset = 3
    vi.advanceTimersByTime(offset)
    const cast = { type: 'use_ability', abilityId: 'spark' } as const
    f.send(cast)
    const paid = f.actor.pendingAttack
    vi.advanceTimersByTime(ABILITY_DEFINITIONS.spark.windupMs)
    expect(f.room.gameplayNow()).toBe(paid?.hitAt)
    expect(f.actor.abilities.availableAt.spark).toBe(paid?.hitAt)
    expect(receipts(f, paid?.actionId)).toEqual(['started'])
    const mana = f.actor.mana
    const energy = f.actor.energy

    f.send(cast)
    expect(f.actor.pendingAttack).toBe(paid)
    expect(f.actor.mana).toBe(mana)
    expect(f.actor.energy).toBe(energy)

    vi.advanceTimersByTime(roomTickMs - offset)
    expect(f.actor.pendingAttack).toBeUndefined()
    expect(receipts(f, paid?.actionId)).toEqual([
        'started',
        'completed',
        'miss',
    ])
    expect(f.events().filter(({ phase }) => phase === 'started')).toHaveLength(
        1
    )
}, 15_000)

it('resolves both auto-repeated Spark casts once when cooldown equals windup', () => {
    const f = setup()
    f.send({
        type: 'auto_action',
        action: { kind: 'ability', abilityId: 'spark' },
    })

    vi.advanceTimersByTime(roomTickMs)
    const first = f.actor.pendingAttack?.actionId
    expect(receipts(f, first)).toEqual(['started'])

    vi.advanceTimersByTime(ABILITY_DEFINITIONS.spark.windupMs)
    expect(f.actor.pendingAttack).toBeUndefined()
    expect(receipts(f, first)).toEqual(['started', 'completed', 'miss'])
    expect(f.events().filter(({ phase }) => phase === 'started')).toHaveLength(
        1
    )

    vi.advanceTimersByTime(roomTickMs)
    const second = f.actor.pendingAttack?.actionId
    expect(second).not.toBe(first)
    expect(receipts(f, second)).toEqual(['started'])
    vi.advanceTimersByTime(ABILITY_DEFINITIONS.spark.windupMs)
    expect(f.actor.pendingAttack).toBeUndefined()
    expect(receipts(f, first)).toEqual(['started', 'completed', 'miss'])
    expect(receipts(f, second)).toEqual(['started', 'completed', 'miss'])
    expect(f.events().filter(({ phase }) => phase === 'started')).toHaveLength(
        2
    )
}, 15_000)

it('preserves a paid Spark while waiting to start removing equipment', () => {
    const f = setup()
    const sword = createItemInstance('simple_sword')
    f.actor.equipment.weapon = sword
    const offset = 3
    vi.advanceTimersByTime(offset)
    f.send({ type: 'use_ability', abilityId: 'spark' })
    const id = f.actor.pendingAttack?.actionId
    vi.advanceTimersByTime(ABILITY_DEFINITIONS.spark.windupMs)

    const unequip = {
        type: 'equipment_action',
        slot: 'weapon',
        action: 'unequip',
    } as const
    f.send(unequip)
    expect(f.actor.equipment.weapon).toBe(sword)
    expect(f.actor.pendingAttack?.actionId).toBe(id)
    vi.advanceTimersByTime(roomTickMs * 2 - offset)
    expect(receipts(f, id)).toEqual(['started', 'completed', 'miss'])

    f.send(unequip)
    expect(f.actor.equipment.weapon).toBe(sword)
    vi.advanceTimersByTime(1000 + roomTickMs)
    expect(f.actor.equipment.weapon).toBeUndefined()
    expect(f.actor.inventory).toContain(sword)
}, 15_000)

it('resolves a due hit before armor completing in the same room tick', () => {
    const f = setup()
    const wearer = joinScenarioRoom(f.room, 'Armor tester', 'vanguard')
    f.actor.position = { x: 88, y: 60 }
    wearer.actor.position = { x: 88, y: 72 }
    setDeclaredHostility(f.actor, wearer.actor, true)
    vi.spyOn(Math, 'random').mockReturnValue(0.5)

    const armor = createItemInstance('chainmail')
    wearer.actor.inventory.push(armor)
    wearer.send({
        type: 'inventory_action',
        action: 'equip',
        itemInstanceId: armor.instanceId,
    })
    const deadline = wearer.actor.snapshot(f.room.gameplayNow()).equipmentChange
        ?.completesAt
    expect(deadline).toBe(f.room.gameplayNow() + 3000)
    vi.advanceTimersByTime(2950)
    f.send({ type: 'attack', targetId: wearer.actor.id })
    expect(f.actor.pendingAttack?.hitAt).toBe(deadline)

    const before = wearer.actor.hp
    vi.advanceTimersByTime(roomTickMs)
    expect(wearer.actor.hp).toBeLessThan(before)
    expect(wearer.actor.equipment.body).toBeUndefined()
    expect(wearer.actor.inventory).toContain(armor)
    expect(
        wearer.actor.snapshot(f.room.gameplayNow()).equipmentChange
    ).toBeUndefined()
}, 15_000)
