import type { PrayerTargeting } from '@my-game-ratata/contracts'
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
const prefer = (preferredTargetId: string): PrayerTargeting => ({
    mode: 'triage',
    preferredTargetId,
})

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
        resolveMotherPrayerPriority(actor, context, 'pray', prefer(healthy.id))
    ).toEqual({
        mode: 'revive',
        targetId: fallen.id,
    })
    expect(
        resolveMotherPrayerPriority(
            actor,
            context,
            'pray',
            prefer(lightlyWounded.id),
            { automatic: true }
        )
    ).toEqual({ mode: 'restore', targetId: lightlyWounded.id })
    fallen.reviveUntil = context.now
    expect(
        resolveMotherPrayerPriority(actor, context, 'pray', prefer(enemy.id))
    ).toEqual({
        mode: 'restore',
        targetId: wounded.id,
    })
    wounded.position.x += 100
    expect(
        resolveMotherPrayerPriority(actor, context, 'pray', prefer(enemy.id))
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
    const intent = resolveMotherPrayerPriority(
        actor,
        context,
        'pray',
        prefer(extra.id)
    )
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
    const intent = resolveMotherPrayerPriority(
        actor,
        context,
        'pray',
        prefer(next.id)
    )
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

it('honors a reachable grave preference, then considers help and Kara before the nearest grave', () => {
    const f = gravePrayerFixture()
    const nearest = {
        ...prayerSource,
        id: 'nearest',
        position: { x: 120, y: 168 },
    }
    const blocked = { ...nearest, id: 'blocked', position: { x: 104, y: 168 } }
    for (const grave of [nearest, blocked]) {
        f.service.register(grave, [], 10_000, 30_000)
    }
    f.actor.facing = 'right'
    const enemy = skeleton(0)
    Object.assign(enemy, {
        faction: 'monsters',
        locationId: f.actor.locationId,
    })
    enemy.position = { x: 144, y: 168 }
    f.characters.set(enemy.id, enemy)
    f.actor.progression.constellations.opened.add('prayer.harm')
    f.actor.hp -= 1
    const context = f.context(10_000)
    const choose = (targeting: PrayerTargeting, automatic = false) =>
        resolveMotherPrayerPriority(f.actor, context, 'pray', targeting, {
            automatic,
        })
    const grave = (id: string) => ({ kind: 'grave', id }) as const
    const chooseGrave = (id: string) => ({
        mode: 'purify_grave',
        target: grave(id),
    })
    const preferSource = {
        mode: 'triage',
        preferredGrave: grave(prayerSource.id),
    } as const
    const preferEnemy = prefer(enemy.id)
    expect(choose(preferSource)).toEqual(chooseGrave(prayerSource.id))
    expect(choose(preferEnemy)).toEqual({
        mode: 'restore',
        targetId: f.actor.id,
    })
    f.actor.hp = f.actor.maxHp
    expect(choose(preferEnemy)).toEqual({ mode: 'harm' })
    enemy.applyDamage(enemy.hp, 10_000)
    expect(choose(preferEnemy, true)).toEqual(chooseGrave(nearest.id))

    // Hide the grave behind the actor by closing the two cells along its approach.
    for (const x of [6, 7]) {
        f.navigation.grid.solid[10 * 20 + x] = true
    }
    expect(
        choose({ mode: 'triage', preferredGrave: grave(blocked.id) }, true)
    ).toEqual(chooseGrave(nearest.id))
})
