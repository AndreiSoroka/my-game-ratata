import type { PrayerIntent, PrayerTargeting } from './abilities'
import { healthPercent } from './health'
import type { CharacterSnapshot } from './index'
import { chooseMotherPrayerPriority } from './prayer'
import {
    distanceOrder,
    eligibleGift,
    nearbyGraves,
} from './prayerPreviewEligibility'
import type { PreviewContext, PreviewTarget } from './prayerPreviewTypes'

export type TriageGift = PreviewTarget & { mode: 'restore' | 'revive' }

export function triageGifts(context: PreviewContext): TriageGift[] {
    const partyHp = new Map(
        context.options.partyMembers?.map((member) => [
            member.id,
            member.hpPercent,
        ])
    )
    const party = (target: CharacterSnapshot): boolean =>
        target.id === context.player.id || partyHp.has(target.id)
    const hp = (target: CharacterSnapshot): number =>
        partyHp.get(target.id) ?? healthPercent(target.health)
    const nearest = (a: CharacterSnapshot, b: CharacterSnapshot): number =>
        distanceOrder(context, a, b)
    const fallen = context.all
        .filter((target) => eligibleGift(context, target, 'revive'))
        .sort(nearest)
    const wounded = context.all
        .filter((target) => eligibleGift(context, target, 'restore'))
        .sort((a, b) => {
            const delta = hp(a) - hp(b)
            return delta === 0 ? nearest(a, b) : delta
        })
    const orderedGifts = (inParty: boolean): TriageGift[] => [
        ...fallen
            .filter((target) => party(target) === inParty)
            .map((target) => ({ id: target.id, mode: 'revive' as const })),
        ...wounded
            .filter((target) => party(target) === inParty)
            .map((target) => ({ id: target.id, mode: 'restore' as const })),
    ]
    return [...orderedGifts(true), ...orderedGifts(false)]
}

export function triageIntent(
    context: PreviewContext,
    undead: readonly CharacterSnapshot[],
    gifts: readonly TriageGift[],
    preferredTargetId?: string
): PrayerIntent {
    const { automatic, preferredGrave } = context.options
    const targeting: PrayerTargeting =
        preferredGrave !== undefined
            ? { mode: 'triage', preferredGrave }
            : {
                  mode: 'triage',
                  ...(preferredTargetId === undefined
                      ? {}
                      : { preferredTargetId }),
              }
    const harm = context.parameters.harm
    const undeadKind = harm ? 'harm' : 'ward'
    const graves = nearbyGraves(context).sort((a, b) =>
        distanceOrder(context, a, b)
    )
    return chooseMotherPrayerPriority(
        [
            ...gifts.map(({ id, mode }) => ({ id, kind: mode })),
            ...undead.map(({ id }) => ({ id, kind: undeadKind }) as const),
            ...graves.map(({ id }) => ({ id, kind: 'purify_grave' as const })),
        ],
        targeting,
        { canHarm: harm, automatic: automatic === true }
    )
}
