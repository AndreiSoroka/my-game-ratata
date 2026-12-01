import { expect, it, vi } from 'vitest'

import {
    setCharacterControl,
    snapshotControl,
} from '../src/game/characterControl'
import { grantRetaliation } from '../src/game/crimeRelations'
import { distance } from '../src/game/math'
import { parseClientMessage } from '../src/game/messages'
import type { GameRoom } from '../src/game/room'
import { handleRoomControl } from '../src/game/roomControl'
import { abilityHero } from './abilityTestHelpers'
import { autoActionFixture as fixture } from './autoActionTestFixture'

function resolveSwing(f: ReturnType<typeof fixture>): void {
    const hitAt = f.actor.pendingAttack?.hitAt
    if (hitAt === undefined) {
        throw new Error('Expected a scheduled attack contact')
    }
    f.resolveHit(hitAt)
}

it('parses one-shot attack commands with exactly one character or typed grave target', () => {
    const action = { kind: 'attack', targetId: 'enemy', once: true }
    const command = { type: 'auto_action', action }
    expect(parseClientMessage(JSON.stringify(command))).toEqual({
        message: command,
    })

    const graveAction = {
        kind: 'attack',
        target: { kind: 'grave', id: 'grave' },
        once: true,
    }
    const graveCommand = { ...command, action: graveAction }
    expect(parseClientMessage(JSON.stringify(graveCommand))).toEqual({
        message: graveCommand,
    })

    for (const invalid of [
        { kind: 'attack', once: true },
        { ...action, targetId: ' ' },
        { ...graveAction, target: { kind: 'grave', id: '' } },
        { ...action, target: { kind: 'grave', id: 'grave' } },
        { ...action, once: false },
        {
            kind: 'ability',
            abilityId: 'barrier',
            targetId: 'enemy',
            once: true,
        },
    ]) {
        expect(
            parseClientMessage(JSON.stringify({ ...command, action: invalid }))
        ).toHaveProperty('error')
    }
})

it('approaches, waits for cooldown and commits one ordinary swing at low energy', () => {
    const f = fixture('vanguard')
    f.hostile()
    f.target.position.x = 148
    f.actor.combat.readyAt = 1400
    f.actor.energy = 0
    const action = {
        kind: 'attack',
        targetId: f.target.id,
        once: true,
    } as const

    expect(f.enable(action)).toBe(true)
    f.tick(1000)
    expect(snapshotControl(f.actor)).toMatchObject({
        action,
        waiting: 'range',
    })
    expect(f.actor.hasPath()).toBe(true)
    const destination = f.actor.path.at(-1)
    if (destination === undefined) {
        throw new Error('Expected a melee approach destination')
    }
    expect(distance(destination, f.target.position)).toBeGreaterThan(4)
    expect(distance(destination, f.target.position)).toBeLessThan(14.4)
    expect(f.events).toEqual([])

    f.target.position.x = 112
    f.tick(1399)
    expect(snapshotControl(f.actor).waiting).toBe('cooldown')
    expect(f.actor.hasPath()).toBe(false)
    expect(f.events).toEqual([])
    f.tick(1400)
    expect(f.actor.pendingAttack).toMatchObject({
        targetId: f.target.id,
        underpowered: true,
    })
    expect(snapshotControl(f.actor).mode).toBe('none')

    resolveSwing(f)
    f.tick(f.actor.combat.readyAt + 1)
    expect(f.events.filter((event) => event.kind === 'attack')).toHaveLength(1)
    expect(f.events.filter((event) => event.kind === 'damage')).toHaveLength(1)
})

it.each(['approaching', 'in windup'] as const)(
    'upgrades to repeat while %s without adding an immediate swing',
    (phase) => {
        const f = fixture('vanguard')
        f.hostile()
        f.target.position.x = phase === 'approaching' ? 148 : 112
        const repeat = { kind: 'attack', targetId: f.target.id } as const
        expect(f.enable({ ...repeat, once: true })).toBe(true)
        f.tick(1000)
        const started = f.actor.pendingAttack

        expect(f.enable(repeat, 1100)).toBe(true)
        expect(snapshotControl(f.actor)).toMatchObject({ action: repeat })
        expect(f.actor.pendingAttack).toBe(started)
        f.target.position.x = 112
        f.tick(1100)
        expect(
            f.events.filter((event) => event.kind === 'attack')
        ).toHaveLength(1)

        const readyAt = f.actor.combat.readyAt
        resolveSwing(f)
        f.tick(readyAt - 1)
        expect(
            f.events.filter((event) => event.kind === 'attack')
        ).toHaveLength(1)
        f.tick(readyAt)
        expect(
            f.events.filter((event) => event.kind === 'attack')
        ).toHaveLength(2)
    }
)

it('preserves the current approach for repeated input and an invalid retarget', () => {
    const f = fixture('vanguard')
    f.hostile()
    f.target.position.x = 148
    const repeat = { kind: 'attack', targetId: f.target.id } as const
    expect(f.enable(repeat)).toBe(true)
    f.tick(1000)
    const current = snapshotControl(f.actor)
    expect(current).toMatchObject({ action: repeat, waiting: 'range' })

    expect(f.enable({ targetId: f.target.id, kind: 'attack' }, 1001)).toBe(true)
    expect(f.enable({ kind: 'attack', targetId: 'missing' }, 1002)).toBe(false)
    expect(snapshotControl(f.actor)).toEqual(current)
    expect(f.actor.hasPath()).toBe(true)
    expect(f.events).toEqual([])

    expect(
        handleRoomControl(
            f.actor,
            {
                type: 'auto_action',
                action: { kind: 'attack', targetId: 'missing' },
            },
            f.world as GameRoom,
            1003
        )
    ).toBe(true)
    expect(f.events).toMatchObject([
        {
            kind: 'notice',
            actorId: f.actor.id,
            audienceIds: [f.actor.id],
            textMessage: {
                key: 'authored.combat.actionTargetUnavailable',
                params: { requestedTargetId: 'missing' },
            },
        },
    ])
    expect(f.events[0]).not.toHaveProperty('targetId')
    expect(snapshotControl(f.actor)).toEqual(current)

    setCharacterControl(f.actor, { type: 'cancel_control' }, f.world, 1004)
    expect(snapshotControl(f.actor).mode).toBe('none')
    expect(f.actor.hasPath()).toBe(false)
})

it('retargets future swings while the in-flight swing keeps its original target', () => {
    const f = fixture('vanguard')
    f.hostile()
    const next = abilityHero('vanguard')
    next.position.x = 110
    grantRetaliation(f.actor, next, 60_000)
    f.characters.push(next)
    expect(f.enable({ kind: 'attack', targetId: f.target.id })).toBe(true)
    f.tick(1000)
    const started = f.actor.pendingAttack
    expect(started).toMatchObject({ targetId: f.target.id })

    expect(f.enable({ kind: 'attack', targetId: next.id }, 1001)).toBe(true)
    expect(f.actor.pendingAttack).toBe(started)
    expect(snapshotControl(f.actor).targetId).toBe(next.id)
    resolveSwing(f)
    f.tick(f.actor.combat.readyAt)
    expect(f.actor.pendingAttack).toMatchObject({ targetId: next.id })
    expect(
        f.events
            .filter((event) => event.kind === 'attack')
            .map(({ targetId }) => targetId)
    ).toEqual([f.target.id, next.id])
})

it.each(['cancelled', 'hidden', 'unreachable'] as const)(
    'stops a %s approach without swinging or choosing a replacement',
    (reason) => {
        const f = fixture('vanguard')
        f.hostile()
        f.target.position.x = 148
        const neighbor = abilityHero('vanguard')
        neighbor.position.x = 112
        grantRetaliation(f.actor, neighbor, 60_000)
        f.characters.push(neighbor)

        expect(
            f.enable({ kind: 'attack', targetId: f.target.id, once: true })
        ).toBe(true)
        f.tick(1000)
        expect(f.actor.hasPath()).toBe(true)
        if (reason === 'cancelled') {
            setCharacterControl(
                f.actor,
                { type: 'cancel_control' },
                f.world,
                1001
            )
        } else if (reason === 'hidden') {
            vi.spyOn(f.context.navigation, 'hasLineOfSight').mockImplementation(
                (_from, to) => to !== f.target.position
            )
        } else {
            vi.spyOn(f.context.navigation, 'findPathWorld').mockReturnValue([])
        }

        expect(f.tick(1400)).toBe(false)
        expect(snapshotControl(f.actor).mode).toBe('none')
        expect(f.actor.hasPath()).toBe(false)
        expect(f.events).toEqual([])
    }
)
