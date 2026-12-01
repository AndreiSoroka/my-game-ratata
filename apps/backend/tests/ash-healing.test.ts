import { expect, it } from 'vitest'

import { handleAbilityCommand } from '../src/game/abilityCommands'
import { bindAshSkeleton, markAshSummon } from '../src/game/ashSkeletonState'
import { GameCharacter } from '../src/game/character'
import { syncAbilityConstellations } from '../src/game/constellations'
import { advancePrayerCast } from '../src/game/prayer'
import { previewPrayer } from '../src/game/prayerContext'
import { applyPrayerGift } from '../src/game/prayerGifts'
import { abilityContext, abilityHero } from './abilityTestHelpers'

function caster(tier = 0, undead = false) {
    const actor = abilityHero('vanguard', undead ? 'undead' : 'humanoid')
    actor.maxHp = 100
    actor.hp = 21
    actor.mana = 30
    actor.abilities.known.add('pray_grave')
    actor.progression.masteries.prayer_grave.level = 12
    for (let rank = 1; rank <= tier; rank += 1) {
        actor.progression.constellations.opened.add(
            `prayer_grave.skeleton_heal${String(rank)}`
        )
    }
    syncAbilityConstellations(actor)
    return actor
}

function patient(archetype: 'skeleton' | 'fat_zombie' = 'skeleton') {
    const actor = new GameCharacter({
        id: archetype,
        nickname: archetype,
        archetype,
        controllerKind: 'mob1',
        faction: 'peaceful',
        spawnPosition: { x: 120, y: 100 },
    })
    actor.maxHp = 150
    actor.hp = 50
    return actor
}

function restore(target: GameCharacter) {
    return {
        type: 'use_ability',
        abilityId: 'pray_grave',
        intent: { mode: 'restore', targetId: target.id },
    } as const
}

function start(
    actor: GameCharacter,
    primary: GameCharacter,
    roll: number,
    others: GameCharacter[] = []
) {
    const context = abilityContext(
        [actor, ...others, primary],
        30_000,
        () => roll
    )
    expect(
        handleAbilityCommand(actor, restore(primary), context)
    ).toContainEqual(
        expect.objectContaining({ kind: 'cast', phase: 'started' })
    )
    expect(actor.mana).toBe(30)
    const endsAt = actor.abilities.casting?.completesAt
    if (endsAt === undefined) {
        throw new Error('Expected an active Ash prayer')
    }
    return {
        context,
        finish: () => advancePrayerCast(actor, endsAt, context),
    }
}

it.each([
    [0, 0.699999, 10],
    [0, 0.7, 0],
    [1, 0.299999, 20],
    [1, 0.3, 10],
    [2, 0.499999, 40],
    [2, 0.5, 20],
    [3, 0.749999, 100],
    [3, 0.75, 40],
] as const)(
    'uses the tier %i exchange at roll %f to restore %i HP',
    (tier, roll, restored) => {
        const actor = caster(tier)
        const target = patient()
        const prayer = start(actor, target, roll)
        expect(actor.hp).toBe(21)
        const events = prayer.finish()
        expect(actor.mana).toBe(25)
        expect(actor.hp).toBe(restored === 0 ? 21 : 1)
        expect(actor.abilities.untrainableHpDamage).toBe(
            restored === 0 ? 0 : 20
        )
        expect(target.hp).toBe(50 + restored)
        expect(events.some((event) => event.kind === 'heal')).toBe(restored > 0)
        expect(events.some((event) => event.kind === 'damage')).toBe(false)
        expect(prayer.finish()).toEqual([])
    }
)

it('preserves Dust Kin and charges only for the actual wound', () => {
    const actor = caster(3)
    actor.hp = actor.maxHp
    const target = patient()
    target.hp = target.maxHp - 10.5
    target.progression.constellations.opened.add('undead.dust_kin')
    const { finish } = start(actor, target, 0.5)
    expect(finish()).toContainEqual(
        expect.objectContaining({ kind: 'heal', amount: 10.5 })
    )
    expect(target.hp).toBe(target.maxHp)
    expect(actor.hp).toBe(98.5)
    expect(actor.abilities.untrainableHpDamage).toBe(1.5)

    const recovery = applyPrayerGift(
        abilityHero(),
        actor,
        { mode: 'restore' },
        34_000,
        1
    )
    expect(actor.hp).toBe(actor.maxHp)
    expect(actor.abilities.untrainableHpDamage).toBe(0)
    expect(recovery.meaningful).toBe(false)
})

it('gives the selected skeleton first use of the shared HP budget', () => {
    const actor = caster(3)
    actor.hp = 4
    actor.progression.constellations.opened.add('prayer_grave.heal_second')
    const primary = abilityHero('vanguard', 'undead')
    primary.hp = primary.maxHp - 4
    bindAshSkeleton(primary, actor)
    const secondary = patient()
    markAshSummon(secondary, actor.id)
    const prayer = start(actor, primary, 0.9, [secondary])
    expect(
        prayer.finish().filter((event) => event.kind === 'heal')
    ).toMatchObject([
        { targetId: primary.id, amount: 4 },
        { targetId: secondary.id, amount: 2 },
    ])
    expect(actor.hp).toBe(1)
    expect(actor.mana).toBe(20)
})

it('applies the transfer threshold only to the skeleton in a mixed cast', () => {
    const actor = caster()
    actor.progression.constellations.opened.add('prayer_grave.heal_second')
    const skeleton = patient()
    const zombie = patient('fat_zombie')
    const { finish } = start(actor, zombie, 0.6, [skeleton])
    expect(finish().filter((event) => event.kind === 'heal')).toMatchObject([
        { targetId: skeleton.id, amount: 10 },
    ])
    expect(zombie.hp).toBe(50)
    expect(actor.hp).toBe(1)
    expect(actor.mana).toBe(20)
})

it('rejects a selected skeleton at 1 HP and still permits ordinary self-healing', () => {
    const actor = caster(3, true)
    actor.hp = 1
    const skeleton = patient()
    const context = abilityContext([actor, skeleton], 30_000)
    expect(
        previewPrayer(actor, context, skeleton.id, 'pray_grave')
    ).toMatchObject({
        intent: { mode: 'restore', targetId: skeleton.id },
        spendsCasterHp: true,
        unavailableReasonMessage: { key: 'authored.prayer.preview.ashHealHp' },
    })
    expect(
        handleAbilityCommand(actor, restore(skeleton), context)
    ).toContainEqual(
        expect.objectContaining({
            textMessage: { key: 'authored.combat.lowAshHealingHp' },
        })
    )
    expect(actor.mana).toBe(30)
    expect(start(actor, actor, 0).finish()).toContainEqual(
        expect.objectContaining({ kind: 'heal', targetId: actor.id, amount: 6 })
    )
    expect(actor.hp).toBe(7)
    expect(skeleton.hp).toBe(50)
})

it('spends neither HP nor mana if the cast is interrupted', () => {
    const actor = caster(3)
    const target = patient()
    const prayer = start(actor, target, 0)
    handleAbilityCommand(actor, { type: 'cancel_prayer' }, prayer.context)
    expect(prayer.finish()).toEqual([])
    expect(actor.hp).toBe(21)
    expect(actor.mana).toBe(30)
    expect(target.hp).toBe(50)
})

it('reports a blocked preferred skeleton and keeps adaptive prayer fallback', () => {
    const actor = caster()
    actor.hp = 1
    const skeleton = patient()
    const context = abilityContext([actor, skeleton], 30_000)
    const command = {
        type: 'use_ability',
        abilityId: 'pray_grave',
        targeting: { mode: 'triage', preferredTargetId: skeleton.id },
    } as const
    expect(handleAbilityCommand(actor, command, context)).toContainEqual(
        expect.objectContaining({
            textMessage: { key: 'authored.combat.lowAshHealingHp' },
        })
    )
    expect(
        handleAbilityCommand(actor, command, context, { automatic: true })
    ).toEqual([])
    expect(actor.mana).toBe(30)

    const zombie = patient('fat_zombie')
    expect(
        handleAbilityCommand(actor, command, {
            ...context,
            characters: [...context.characters, zombie],
        })
    ).toContainEqual(
        expect.objectContaining({
            kind: 'cast',
            phase: 'started',
            targetId: zombie.id,
        })
    )
})
