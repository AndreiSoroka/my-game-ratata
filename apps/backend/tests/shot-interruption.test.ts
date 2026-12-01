import { ABILITY_DEFINITIONS } from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { applyCharacterDamage } from '../src/game/characterDamage'
import {
    attemptAbilityAttack,
    attemptAttack,
    resolvePendingAttackHit,
} from '../src/game/combat'
import { takeProjectileInterruptions } from '../src/game/combatInterruption'
import { abilityContext, abilityHero } from './abilityTestHelpers'

function encounter() {
    const ranger = abilityHero('ranger')
    const skeleton = new GameCharacter({
        id: 'skeleton',
        nickname: 'Skeleton',
        archetype: 'skeleton',
        controllerKind: 'mob1',
        faction: 'monsters',
        spawnPosition: { x: 104, y: 100 },
    })
    const { navigation } = abilityContext([ranger, skeleton])
    const context = (
        actor: GameCharacter,
        target: GameCharacter,
        now: number
    ) => ({
        actor,
        targetId: target.id,
        targets: [target],
        navigation,
        tileSize: navigation.grid.tileWidth,
        random: () => 0.99,
        respawnDelayMsFor: () => 15_000,
        now,
    })
    const shot = (now: number) => {
        const [start] = attemptAbilityAttack(
            context(ranger, skeleton, now),
            'shot'
        )
        const pending = ranger.pendingAttack
        if (start?.phase !== 'started' || pending === undefined) {
            throw new Error('Expected Quick Shot to start')
        }
        return { start, pending }
    }
    return { ranger, skeleton, context, shot }
}

it('ends a paid Quick Shot once when struck by a skeleton and accepts another shot after stun', () => {
    const { ranger, skeleton, context, shot } = encounter()
    const [strike] = attemptAbilityAttack(
        context(skeleton, ranger, 1000),
        'skeleton_strike'
    )
    if (strike?.kind !== 'attack' || skeleton.pendingAttack === undefined) {
        throw new Error('Expected the skeleton to begin a strike')
    }
    const strikeAt = skeleton.pendingAttack.hitAt
    const priorEnergy = ranger.energy
    const { start, pending } = shot(strikeAt - 100)
    const shotDeadline = ranger.abilities.availableAt.shot
    const attackDeadline = ranger.combat.readyAt
    expect(ranger.energy).toBe(priorEnergy - ABILITY_DEFINITIONS.shot.energy)

    expect(
        resolvePendingAttackHit(context(skeleton, ranger, strikeAt))
    ).toContainEqual(
        expect.objectContaining({
            kind: 'status',
            statusId: 'stun',
            targetId: ranger.id,
        })
    )
    expect(ranger.stunUntil).toBe(strikeAt + 800)
    expect(ranger.energy).toBe(
        priorEnergy -
            ABILITY_DEFINITIONS.shot.energy -
            Math.ceil(ABILITY_DEFINITIONS.skeleton_strike.energy / 2)
    )
    expect(ranger.abilities.availableAt.shot).toBe(shotDeadline)
    expect(ranger.combat.readyAt).toBe(attackDeadline)

    ranger.clearPendingAttackHit()
    expect(
        resolvePendingAttackHit(context(ranger, skeleton, pending.hitAt))
    ).toEqual([])
    expect(takeProjectileInterruptions([ranger])).toEqual([
        expect.objectContaining({
            kind: 'attack',
            abilityId: 'shot',
            phase: 'interrupted',
            actorId: ranger.id,
            actionId: start.actionId,
            locationId: ranger.locationId,
        }),
    ])
    expect(takeProjectileInterruptions([ranger])).toEqual([])
    expect(
        attemptAttack(context(ranger, skeleton, ranger.stunUntil - 1))
    ).toEqual([])
    expect(
        attemptAbilityAttack(
            context(ranger, skeleton, ranger.stunUntil - 1),
            'shot'
        )
    ).toEqual([])
    const next = shot(ranger.stunUntil)
    expect(next.start.actionId).not.toBe(start.actionId)
    expect(
        resolvePendingAttackHit(context(ranger, skeleton, next.pending.hitAt))
    ).toContainEqual(
        expect.objectContaining({ kind: 'damage', targetId: skeleton.id })
    )
})

it('ends a pending Quick Shot once when the ranger dies before release', () => {
    const { ranger, skeleton, context, shot } = encounter()
    const { start, pending } = shot(1000)
    applyCharacterDamage(ranger, ranger.hp, pending.hitAt - 50)
    expect(ranger.alive).toBe(false)
    expect(
        resolvePendingAttackHit(context(ranger, skeleton, pending.hitAt))
    ).toEqual([])
    expect(takeProjectileInterruptions([ranger])).toEqual([
        expect.objectContaining({
            kind: 'attack',
            abilityId: 'shot',
            phase: 'interrupted',
            actorId: ranger.id,
            actionId: start.actionId,
        }),
    ])
    expect(takeProjectileInterruptions([ranger])).toEqual([])
})

it('does not requeue an interruption already returned by pending hit resolution', () => {
    const { ranger, skeleton, context, shot } = encounter()
    const { start, pending } = shot(1000)
    ranger.stunUntil = pending.hitAt + 1
    expect(
        resolvePendingAttackHit(context(ranger, skeleton, pending.hitAt))
    ).toEqual([
        expect.objectContaining({
            kind: 'attack',
            abilityId: 'shot',
            phase: 'interrupted',
            actorId: ranger.id,
            actionId: start.actionId,
        }),
    ])
    expect(takeProjectileInterruptions([ranger])).toEqual([])
})
