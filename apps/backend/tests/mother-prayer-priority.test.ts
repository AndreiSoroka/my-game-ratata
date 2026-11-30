import { expect, it } from 'vitest'

import { advancePrayerCast, pray } from '../src/game/prayer'
import { resolveMotherPrayerPriority } from '../src/game/prayerSelection'
import { abilityContext, abilityHero } from './abilityTestHelpers'
import { gravePrayerFixture, prayerSource } from './gravePrayerTestHelpers'

function skeleton(offset: number) {
    const target = abilityHero('vanguard', 'undead')
    target.position.x += offset
    return target
}

it('uses eligible focus, then fallen party and the lowest remaining HP percentage', () => {
    const actor = abilityHero()
    const fallen = abilityHero()
    const wounded = abilityHero('vanguard')
    const lightlyWounded = abilityHero()
    const stranger = abilityHero()
    const enemy = skeleton(1)
    const healthy = abilityHero()
    fallen.applyDamage(fallen.hp, 0)
    actor.hp = actor.maxHp * 0.5
    lightlyWounded.hp = lightlyWounded.maxHp * 0.7
    wounded.hp = wounded.maxHp * 0.4
    stranger.hp = 1
    actor.progression.constellations.opened.add('prayer.harm')
    Object.assign(enemy, { faction: 'monsters' })
    const party = new Set([actor.id, fallen.id, wounded.id, lightlyWounded.id])
    const context = {
        ...abilityContext([
            actor,
            lightlyWounded,
            stranger,
            enemy,
            wounded,
            fallen,
            healthy,
        ]),
        sameParty: (left: string, right: string) =>
            party.has(left) && party.has(right),
    }
    expect(
        resolveMotherPrayerPriority(actor, context, 'pray', healthy.id)
    ).toEqual({
        mode: 'revive',
        targetId: fallen.id,
    })
    expect(
        resolveMotherPrayerPriority(actor, context, 'pray', lightlyWounded.id, {
            automatic: true,
        })
    ).toEqual({ mode: 'restore', targetId: lightlyWounded.id })
    fallen.reviveUntil = context.now
    expect(
        resolveMotherPrayerPriority(actor, context, 'pray', enemy.id)
    ).toEqual({
        mode: 'restore',
        targetId: wounded.id,
    })
    wounded.position.x += 100
    expect(
        resolveMotherPrayerPriority(actor, context, 'pray', enemy.id)
    ).toEqual({
        mode: 'restore',
        targetId: actor.id,
    })
})

it('prepays the closest affordable undead after the primary even at base rank, and rechecks recipients', () => {
    const actor = abilityHero()
    actor.hp -= 10
    actor.mana = 15
    actor.progression.constellations.opened.add('prayer.harm')
    const nearest = skeleton(8)
    const next = skeleton(16)
    const extra = skeleton(24)
    Object.assign(nearest, { faction: 'monsters' })
    const context = abilityContext([actor, extra, next, nearest])
    const intent = resolveMotherPrayerPriority(actor, context, 'pray', extra.id)
    pray(actor, context.now, undefined, context, intent, 'pray', {
        priority: true,
    })
    const cast = actor.abilities.casting
    if (cast === null) {
        throw new Error('Expected a Kara cast')
    }
    expect(cast.plan?.targets).toEqual([
        { kind: 'restore', id: actor.id },
        { kind: 'harm', id: nearest.id },
        { kind: 'harm', id: next.id },
    ])
    expect(actor.mana).toBe(0)
    nearest.position.x += 100
    expect(advancePrayerCast(actor, cast.completesAt, context)).toEqual(
        expect.arrayContaining([
            expect.objectContaining({ kind: 'heal', targetId: actor.id }),
            expect.objectContaining({ kind: 'damage', targetId: next.id }),
        ])
    )
    expect(nearest.hp).toBe(nearest.maxHp)
    expect(extra.hp).toBe(extra.maxHp)
    expect(advancePrayerCast(actor, cast.completesAt, context)).toEqual([])
})

it('finishes an untargeted Kara cast when another prepaid undead remains in range', () => {
    const actor = abilityHero()
    actor.mana = 10
    actor.progression.constellations.opened.add('prayer.harm')
    const first = skeleton(8)
    const next = skeleton(12)
    const context = abilityContext([actor, next, first])
    const intent = resolveMotherPrayerPriority(actor, context, 'pray', next.id)
    expect(intent).toEqual({ mode: 'harm' })
    pray(actor, context.now, undefined, context, intent, 'pray', {
        priority: true,
    })
    const cast = actor.abilities.casting
    if (cast === null) {
        throw new Error('Expected a Kara cast')
    }
    first.position.x += 100
    expect(advancePrayerCast(actor, cast.completesAt, context)).toContainEqual(
        expect.objectContaining({ kind: 'damage', targetId: next.id })
    )
})

it('keeps explicit grave purification as the primary target and pays Kara separately', () => {
    const f = gravePrayerFixture()
    f.actor.mana = 10
    f.actor.progression.constellations.opened.add('prayer.harm')
    const target = skeleton(0)
    target.locationId = f.actor.locationId
    target.position = { x: f.actor.position.x + 8, y: f.actor.position.y }
    f.characters.set(target.id, target)
    f.begin()
    const cast = f.actor.abilities.casting
    if (cast === null) {
        throw new Error('Expected a grave purification cast')
    }
    expect(cast.plan?.targets).toEqual([
        { kind: 'purify_grave', id: prayerSource.id },
        { kind: 'harm', id: target.id },
    ])
    expect(f.actor.mana).toBe(0)
    expect(f.advance(cast.completesAt)).toEqual(
        expect.arrayContaining([
            expect.objectContaining({ kind: 'grave_purification_progress' }),
            expect.objectContaining({ kind: 'damage', targetId: target.id }),
        ])
    )
})
