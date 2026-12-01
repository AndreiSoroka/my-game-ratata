import { expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import {
    setCharacterControl,
    snapshotControl,
} from '../src/game/characterControl'
import { resolvePendingAttackHit } from '../src/game/combat'
import { effectiveAttackEnergyCost } from '../src/game/effectiveParameters'
import { createItemInstance } from '../src/game/inventory'
import { parseClientMessage } from '../src/game/messages'
import { autoActionFixture } from './autoActionTestFixture'

const command = { type: 'weak_auto_attack' } as const

it('accepts a weak-attack request without an actor or a target from the client', () => {
    expect(parseClientMessage(JSON.stringify(command))).toEqual({
        message: command,
    })
    for (const extra of [{ targetId: 'other' }, { actorId: 'other' }]) {
        expect(
            parseClientMessage(JSON.stringify({ ...command, ...extra }))
        ).toHaveProperty('error')
    }
})

it('keeps waiting after a skeleton drains energy and allows one requested weak swing', () => {
    const f = autoActionFixture('vanguard')
    const skeleton = new GameCharacter({
        id: 'enemy-skeleton',
        nickname: 'Skeleton',
        controllerKind: 'mob1',
        archetype: 'skeleton',
        spawnPosition: { x: 112, y: 100 },
    })
    f.characters.push(skeleton)
    f.actor.energy = 6
    f.world.requestAttack(skeleton, 1000, f.actor.id)
    const hitAt = pendingHitAt(skeleton)
    expect(
        resolvePendingAttackHit({
            actor: skeleton,
            targets: f.characters,
            navigation: f.context.navigation,
            tileSize: 16,
            now: hitAt,
            random: () => 0.9,
            respawnDelayMsFor: () => 15_000,
        })
    ).toContainEqual(
        expect.objectContaining({ kind: 'damage', targetId: f.actor.id })
    )
    expect(f.actor.energy).toBe(0)

    const action = { kind: 'attack', targetId: skeleton.id } as const
    expect(f.enable(action, hitAt)).toBe(true)
    f.tick(hitAt)
    expect(snapshotControl(f.actor)).toMatchObject({
        action,
        waiting: 'resources',
    })
    expect(f.actor.pendingAttack).toBeUndefined()
    expect(setCharacterControl(f.actor, command, f.world, hitAt)).toBe(true)
    expect(setCharacterControl(f.actor, command, f.world, hitAt)).toBe(false)
    expect(f.actor.pendingAttack).toMatchObject({
        targetId: skeleton.id,
        underpowered: true,
        canStun: false,
    })
    expect(f.actor.energy).toBe(0)

    f.resolveHit(pendingHitAt(f.actor))
    expect(f.events).toContainEqual(
        expect.objectContaining({
            kind: 'damage',
            targetId: skeleton.id,
            hitQuality: 'weak',
        })
    )
    const readyAt = f.actor.combat.readyAt
    f.tick(readyAt)
    expect(snapshotControl(f.actor)).toMatchObject({
        action,
        waiting: 'resources',
    })
    expect(f.actor.pendingAttack).toBeUndefined()
    f.actor.energy = effectiveAttackEnergyCost(f.actor)
    expect(setCharacterControl(f.actor, command, f.world, readyAt)).toBe(false)
    f.tick(readyAt)
    expect(f.actor.pendingAttack).toMatchObject({
        targetId: skeleton.id,
        underpowered: false,
    })
})

function pendingHitAt(actor: GameCharacter): number {
    const at = actor.pendingAttack?.hitAt
    if (at === undefined) {
        throw new Error('Expected a pending melee attack')
    }
    return at
}

it('revalidates reach, weapon, locks and the active repeat before spending energy', () => {
    const f = autoActionFixture('vanguard')
    f.hostile()
    f.actor.energy = 5
    expect(setCharacterControl(f.actor, command, f.world, 1000)).toBe(false)
    expect(f.enable({ kind: 'attack', targetId: f.target.id })).toBe(true)
    f.tick(1000)
    expect(snapshotControl(f.actor).waiting).toBe('resources')

    f.target.position.x = 148
    expect(setCharacterControl(f.actor, command, f.world, 1050)).toBe(false)
    f.target.position.x = 112
    f.actor.equipment.weapon = {
        ...createItemInstance('simple_sword'),
        durability: 0,
    }
    expect(setCharacterControl(f.actor, command, f.world, 1050)).toBe(false)
    delete f.actor.equipment.weapon
    f.actor.stunUntil = 1100
    expect(setCharacterControl(f.actor, command, f.world, 1050)).toBe(false)
    f.actor.setMoveInput({ x: 0, y: 1 })
    expect(setCharacterControl(f.actor, command, f.world, 1100)).toBe(false)
    expect(f.actor.energy).toBe(5)
    expect(f.actor.pendingAttack).toBeUndefined()
    expect(f.events).toEqual([])
})
