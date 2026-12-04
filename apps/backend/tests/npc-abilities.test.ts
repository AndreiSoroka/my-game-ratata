import type {
    AbilityClientMessage,
    GameEventPayload,
} from '@my-game-ratata/contracts'
import { expect, it, vi } from 'vitest'

import { handleAbilityCommand } from '../src/game/abilityCommands'
import type { CompanionWorld } from '../src/game/agentDecisions'
import type { GameCharacter } from '../src/game/character'
import { advanceRevive } from '../src/game/characterLife'
import { ClericController } from '../src/game/clericController'
import {
    attemptAttack,
    isTargetInAttackRange,
    resolvePendingAttackHit,
} from '../src/game/combat'
import { advanceEquipmentChange } from '../src/game/equipmentChange'
import { createItemInstance, inventoryCapacity } from '../src/game/inventory'
import { requestNpcAttack, trySkeletonStrike } from '../src/game/npcAbilities'
import type { GameRoom } from '../src/game/room'
import { createInventoryRequester } from '../src/game/roomEconomy'
import { createSkeleton } from '../src/game/spawns'
import { WorldLocations } from '../src/game/worldLocations'
import { abilityContext, abilityHero } from './abilityTestHelpers'

function npcWorld(characters: GameCharacter[]) {
    const context = abilityContext(characters)
    const published: GameEventPayload[] = []
    const world: CompanionWorld & {
        publishEvents: (events: GameEventPayload[]) => void
    } = {
        charactersFor: () => characters,
        navigationFor: () => context.navigation,
        getCharacter: (id) => characters.find((actor) => actor.id === id),
        findVisibleTarget: () => undefined,
        requestAttack: () => undefined,
        requestAbility: (actor, message, now) =>
            handleAbilityCommand(actor, message, { ...context, now }),
        publishEvents: (events) => {
            published.push(...events)
        },
    }
    return { world, published, context }
}

function autonomousPriest(...patients: GameCharacter[]) {
    const actor = abilityHero('cleric', 'humanoid', 'scripted')
    actor.abilities.known.add('pray_road')
    const { world, published, context } = npcWorld([actor, ...patients])
    const controller = new ClericController()
    return {
        actor,
        published,
        update: (now: number) =>
            controller.update(actor, world as GameRoom, now),
        finishCast: () => {
            const cast = actor.abilities.casting
            if (cast === null) {
                throw new Error('Expected the priest to be praying')
            }
            const now = cast.completesAt
            published.push(
                ...advanceRevive(
                    actor,
                    (id) => world.getCharacter(id),
                    now,
                    () => 0,
                    {
                        ...context,
                        now,
                    }
                )
            )
            return now + 1
        },
    }
}

it('scripted support priest submits the same paid contextual prayer and respects cooldown', () => {
    const actor = abilityHero('cleric', 'humanoid', 'scripted')
    const wounded = abilityHero()
    wounded.hp -= 12
    const { world, published, context } = npcWorld([actor, wounded])
    const controller = new ClericController()
    controller.update(actor, world as GameRoom, 1000)
    expect(actor.mana).toBe(35)
    published.push(
        ...advanceRevive(
            actor,
            (id) => context.characters.find((target) => target.id === id),
            4000,
            () => 0,
            { ...context, now: 4000 }
        )
    )
    expect(actor.mana).toBe(35)
    expect(wounded.hp).toBeGreaterThan(wounded.maxHp - 12)
    expect(published).toContainEqual(
        expect.objectContaining({ kind: 'heal', targetId: wounded.id })
    )
    controller.update(actor, world as GameRoom, 3999)
    expect(actor.mana).toBe(35)
})

it('heals before restoring energy, finishes the active prayer and waits once everyone recovers', () => {
    const patient = abilityHero()
    const other = abilityHero()
    const priest = autonomousPriest(patient, other)
    const fullEnergy = patient.energy

    priest.update(1000)
    expect(priest.published).toEqual([])
    patient.hp -= 1
    patient.energy -= 1
    priest.update(1001)
    expect(priest.actor.abilities.casting).toMatchObject({
        abilityId: 'pray',
        targetId: patient.id,
    })
    priest.update(1002)
    expect(
        priest.published.filter((event) => event.phase === 'started')
    ).toHaveLength(1)

    let now = priest.finishCast()
    expect(patient.hp).toBe(patient.maxHp)
    priest.update(now)
    expect(priest.actor.abilities.casting).toMatchObject({
        abilityId: 'pray_road',
        targetId: patient.id,
    })
    other.hp -= 1
    priest.update(now + 1)
    expect(priest.actor.abilities.casting).toMatchObject({
        abilityId: 'pray_road',
        targetId: patient.id,
    })

    now = priest.finishCast()
    expect(patient.energy).toBe(fullEnergy)
    priest.update(now)
    expect(priest.actor.abilities.casting).toMatchObject({
        abilityId: 'pray',
        targetId: other.id,
    })
    now = priest.finishCast()
    const mana = priest.actor.mana
    priest.update(now)
    priest.update(now + 3000)
    expect(priest.actor.abilities.casting).toBeNull()
    expect(priest.actor.mana).toBe(mana)
    expect(
        priest.published
            .filter((event) => event.phase === 'started')
            .map((event) => event.abilityId)
    ).toEqual(['pray', 'pray_road', 'pray'])
})

it('waits for available health support and ignores out-of-range or self-only energy need', () => {
    const patient = abilityHero()
    const priest = autonomousPriest(patient)
    priest.actor.energy -= 10
    priest.update(1000)
    expect(priest.published).toEqual([])
    patient.energy -= 10
    patient.position.x += 64
    priest.update(1001)
    expect(priest.published).toEqual([])

    patient.position.x -= 48
    patient.hp -= 1
    priest.actor.abilities.availableAt.pray = 2000
    priest.update(1999)
    expect(priest.published).toEqual([])
    priest.actor.mana = 4
    priest.update(2000)
    expect(priest.published).toEqual([])
    priest.actor.mana = 40
    priest.update(2001)
    expect(priest.actor.abilities.casting).toMatchObject({
        abilityId: 'pray',
        targetId: patient.id,
    })
})
it('chooses a safe basic prayer over mixed harm and respects human and model control', () => {
    const actor = abilityHero('cleric', 'humanoid', 'scripted')
    actor.hp -= 10
    actor.progression.constellations.opened.add('prayer.harm')
    actor.abilities.known.add('pray_woven')
    for (const id of ['prayer.area', 'prayer.targets1']) {
        actor.progression.constellations.opened.add(id)
    }
    const undead = abilityHero('vanguard', 'undead')
    const { world, context } = npcWorld([actor, undead])
    const request = vi.spyOn(world, 'requestAbility')
    const controller = new ClericController()
    controller.update(actor, world as GameRoom, 1000)
    expect(request).toHaveBeenCalledExactlyOnceWith(
        actor,
        {
            type: 'use_ability',
            abilityId: 'pray',
            intent: { mode: 'restore', targetId: actor.id },
        },
        1000
    )
    const hp = undead.hp
    advanceRevive(
        actor,
        () => undefined,
        4000,
        () => 0,
        { ...context, now: 4000 }
    )
    expect(undead.hp).toBe(hp)
    expect(actor.hp).toBeGreaterThan(actor.maxHp - 10)
    actor.hp -= 1
    for (const source of ['human', 'model'] as const) {
        actor.soul.controlSource = source
        controller.update(actor, world as GameRoom, 5000)
    }
    expect(request).toHaveBeenCalledTimes(1)
})
it('skeleton policy only chooses a heavy-strike intention and leaves combat mutation to the common port', () => {
    const actor = abilityHero('vanguard', 'undead', 'mob1')
    actor.equipment.weapon = createItemInstance('old_sword')
    const target = abilityHero()
    const { world, published } = npcWorld([actor, target])
    const request = vi.fn<
        (
            actor: GameCharacter,
            message: AbilityClientMessage,
            now: number
        ) => GameEventPayload[]
    >(() => [
        {
            kind: 'attack',
            actorId: actor.id,
            targetId: target.id,
            abilityId: 'skeleton_strike',
        },
    ])
    world.requestAbility = request
    const before = target.hp
    expect(trySkeletonStrike(actor, target, world, 1000)).toBe(true)
    expect(request).toHaveBeenLastCalledWith(
        actor,
        {
            type: 'use_ability',
            abilityId: 'skeleton_strike',
            targetId: target.id,
        },
        1000
    )
    expect(target.hp).toBe(before)
    expect(published).toHaveLength(1)
    actor.abilities.availableAt.skeleton_strike = 9000
    expect(trySkeletonStrike(actor, target, world, 2000)).toBe(false)
    actor.abilities.availableAt.skeleton_strike = 0
    actor.energy = 23
    expect(trySkeletonStrike(actor, target, world, 2000)).toBe(false)
    expect(request).toHaveBeenCalledTimes(1)
})

it('stows a broken sword when the skeleton has bag space and resumes ordinary melee', () => {
    const target = abilityHero()
    const { world, context, published } = npcWorld([target])
    const requestAbility = vi.spyOn(world, 'requestAbility')
    const locations = new WorldLocations(context.navigation)
    const { character: actor } = createSkeleton(context.navigation)
    const sword = actor.equipment.weapon
    if (sword === undefined) {
        throw new Error('Expected a skeleton with its starting sword')
    }
    const now = Date.now()
    sword.durability = 0
    target.position = { x: actor.position.x, y: actor.position.y + 16 }
    actor.inventory = Array.from({ length: inventoryCapacity }, () =>
        createItemInstance('boots')
    )
    const attack = {
        actor,
        now,
        targets: [target],
        targetId: target.id,
        tileSize: context.navigation.grid.tileWidth,
        navigation: context.navigation,
        respawnDelayMsFor: () => 0,
        random: () => 0.5,
    }
    world.requestInventoryAction = createInventoryRequester(() => locations)
    world.requestAttack = (_actor, at) => {
        published.push(...attemptAttack({ ...attack, now: at ?? now }))
    }

    requestNpcAttack(actor, target, world, now)
    expect(actor.equipment.weapon).toBe(sword)
    expect(actor.inventory).toHaveLength(inventoryCapacity)
    expect(published).toEqual([])

    actor.inventory.pop()
    requestNpcAttack(actor, target, world, now)
    expect(actor.equipment.weapon).toBe(sword)
    expect(published.map(({ kind }) => kind)).toEqual(['equipment_change'])
    const completesAt = now + 1000
    published.push(...advanceEquipmentChange(actor, completesAt))
    expect(actor.equipment.weapon).toBeUndefined()
    expect(actor.inventory.at(-1)).toBe(sword)
    expect(actor.snapshot(completesAt).visualId).toBe('skeleton_swordless')
    requestNpcAttack(actor, target, world, completesAt)
    expect(isTargetInAttackRange(actor, target, attack.tileSize)).toBe(true)
    expect(requestAbility).not.toHaveBeenCalled()
    expect(published.map(({ kind }) => kind)).toEqual([
        'equipment_change',
        'item_equip',
        'attack',
    ])
    expect(published[2]).toMatchObject({
        actorId: actor.id,
        attackOrigin: 'basic',
        delivery: 'melee_physical',
    })
    expect(
        resolvePendingAttackHit({ ...attack, now: completesAt + 500 })
    ).toContainEqual(
        expect.objectContaining({
            kind: 'damage',
            actorId: actor.id,
            amount: 3,
        })
    )
})

it('a refusal to fight blocks both a special strike and its ordinary-attack fallback', () => {
    const actor = abilityHero('vanguard', 'undead', 'mob1')
    Object.assign(actor, { id: 'npc_princess_1' })
    const target = abilityHero()
    const { world } = npcWorld([actor, target])
    const ability = vi.spyOn(world, 'requestAbility')
    const basic = vi.spyOn(world, 'requestAttack')
    requestNpcAttack(actor, target, world, 1000)
    expect(ability).not.toHaveBeenCalled()
    expect(basic).not.toHaveBeenCalled()
})
