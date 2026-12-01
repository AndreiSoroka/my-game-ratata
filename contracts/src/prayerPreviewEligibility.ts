import { isMotherPrayer, type PrayerMode, prayerSchoolId } from './abilities'
import type { WorldGraveSnapshot } from './graves'
import { healthNeedsRestoration } from './health'
import type { CharacterSnapshot } from './index'
import { PRAYER_SCHOOL_DEFINITIONS } from './prayer'
import {
    harmPermitsTarget,
    previewDistance,
    previewModeGeometry,
} from './prayerPreviewParameters'
import type { PreviewContext } from './prayerPreviewTypes'
import { resourceNeedsRestoration } from './resources'

function nearby(
    context: PreviewContext,
    target: CharacterSnapshot,
    mode: PrayerMode
): boolean {
    return (
        !target.tags.includes('offline') &&
        target.life?.retired !== true &&
        previewDistance(context, target) <=
            previewModeGeometry(context, mode).radius &&
        (target.id === context.player.id ||
            (context.options.canReach?.(target) ?? true))
    )
}
function resourceMissing(
    context: PreviewContext,
    target: CharacterSnapshot
): boolean {
    if (context.profile.resource === 'hp') {
        return healthNeedsRestoration(target.health)
    }
    return resourceNeedsRestoration(target.resources[context.profile.resource])
}
export function eligibleGift(
    context: PreviewContext,
    target: CharacterSnapshot,
    mode: 'restore' | 'revive',
    allowFull = false
): boolean {
    if (!nearby(context, target, mode) || !canAid(context, target)) {
        return false
    }
    if (mode === 'revive') {
        return (
            (!isMotherPrayer(context.abilityId) ||
                target.faction === context.player.faction) &&
            eligibleRevival(context, target)
        )
    }
    return (
        target.alive &&
        context.profile.restoreTypes.includes(target.creatureType) &&
        (allowFull || resourceMissing(context, target))
    )
}

function canAid(context: PreviewContext, target: CharacterSnapshot): boolean {
    return (
        target.id === context.player.id ||
        (context.options.canAid?.(target) ??
            target.faction === context.player.faction)
    )
}

export function roadSongCanHelpPreview(context: PreviewContext): boolean {
    const radius =
        context.parameters.energyRecoveryRadius ?? context.parameters.radius
    return context.all.some(
        (target) =>
            target.alive &&
            target.trainingTarget === undefined &&
            target.life?.retired !== true &&
            !target.tags.includes('offline') &&
            canAid(context, target) &&
            resourceNeedsRestoration(target.resources.energy) &&
            previewDistance(context, target) <= radius &&
            (target.id === context.player.id ||
                (context.options.canReach?.(target) ?? true))
    )
}
export function harmTargets(context: PreviewContext): CharacterSnapshot[] {
    if (!context.parameters.harm && (context.parameters.wardRank ?? 0) <= 0) {
        return []
    }
    return context.all
        .filter(
            (target) =>
                target.alive &&
                (!isMotherPrayer(context.abilityId) ||
                    target.id !== context.player.id) &&
                nearby(context, target, 'harm') &&
                harmPermitsTarget(context, target)
        )
        .sort((a, b) => distanceOrder(context, a, b))
}

export function distanceOrder(
    context: PreviewContext,
    a: Pick<CharacterSnapshot, 'id' | 'position'>,
    b: Pick<CharacterSnapshot, 'id' | 'position'>
): number {
    const delta = previewDistance(context, a) - previewDistance(context, b)
    return delta !== 0 ? delta : a.id.localeCompare(b.id)
}
function eligibleRevival(
    context: PreviewContext,
    target: CharacterSnapshot
): boolean {
    return (
        !target.alive &&
        (target.life?.reviveMsLeft ?? 0) > 0 &&
        (context.player.progression?.resurrectionSchools?.includes(
            prayerSchoolId(context.abilityId)
        ) === true ||
            (prayerSchoolId(context.abilityId) === 'pray' &&
                context.player.progression?.resurrectionUnlocked === true)) &&
        context.profile.reviveTypes.includes(target.creatureType)
    )
}

export function nearbyGraves(context: PreviewContext): WorldGraveSnapshot[] {
    if (
        !PRAYER_SCHOOL_DEFINITIONS[prayerSchoolId(context.abilityId)].canPurify
    ) {
        return []
    }
    return [...(context.options.graves ?? [])].filter(
        (grave) =>
            context.player.abilities?.known.includes(context.abilityId) ===
                true &&
            grave.phase !== 'purified' &&
            Math.hypot(
                grave.position.x - context.player.position.x,
                grave.position.y - context.player.position.y
            ) <= context.parameters.radius &&
            (context.options.canReachGrave?.(grave) ?? true)
    )
}
