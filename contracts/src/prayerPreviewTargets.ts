import { isMotherPrayer, type PrayerIntent } from './abilities'
import type { CharacterSnapshot } from './index'
import { chooseOtherPrayerPriority } from './prayer'
import { affordableMotherPreview } from './prayerPreviewBudget'
import {
    affordableGift,
    blockedPreferredAshHeal,
    distanceOrder,
    eligibleGift,
    harmTargets,
    nearbyGraves,
    orderedGiftCandidates,
    roadSongCanHelpPreview,
} from './prayerPreviewEligibility'
import { previewTargetLimit } from './prayerPreviewParameters'
import {
    type TriageGift,
    triageGifts,
    triageIntent,
} from './prayerPreviewTriage'
import type { PreviewContext, PreviewTarget } from './prayerPreviewTypes'
export type { PrayerPreviewOptions, PreviewContext } from './prayerPreviewTypes'

const devotion = Object.freeze({ mode: 'devotion' as const })

export function choosePrayerPreviewTargets(
    context: PreviewContext,
    selectedId?: string
) {
    const undead = harmTargets(context)
    const triage = isTriagePreview(context) ? triageGifts(context) : undefined
    const selected =
        (triage !== undefined
            ? triageIntent(context, undead, triage, selectedId)
            : !isMotherPrayer(context.abilityId) &&
                (context.options.triage === true || selectedId === undefined)
              ? otherPriorityIntent(context, undead, selectedId)
              : chooseIntent(context, undead, selectedId)) ?? devotion
    const intent = forcedSelfIntent(context, selected, selectedId)
    const targets = previewTargets(context, intent, undead, selected, triage)
    const harmed = context.parameters.harm
        ? targets
              .filter((entry) => entry.mode === 'harm')
              .flatMap((entry) =>
                  context.all.filter((target) => target.id === entry.id)
              )
        : []
    return { intent, targets, harmed }
}

function isTriagePreview(context: PreviewContext): boolean {
    return context.options.triage === true && isMotherPrayer(context.abilityId)
}

function otherPriorityIntent(
    context: PreviewContext,
    harmed: readonly CharacterSnapshot[],
    selectedId: string | undefined
): PrayerIntent {
    const { player, abilityId, options } = context
    const road = abilityId === 'pray_road'
    if (
        road &&
        options.triage === true &&
        options.automatic === true &&
        !roadSongCanHelpPreview(context)
    ) {
        return devotion
    }
    const ordered = orderedGiftCandidates(context).filter(
        (target) => target.trainingTarget === undefined
    )
    const intent = chooseOtherPrayerPriority(
        ordered,
        player,
        selectedId,
        (target, mode, preferred) =>
            mode === 'harm'
                ? harmed.includes(target)
                : affordableGift(
                      context,
                      target,
                      mode,
                      road && (preferred || target.id === player.id)
                  )
    )
    return intent.mode === 'devotion'
        ? (blockedPreferredAshHeal(context, ordered, selectedId) ?? intent)
        : intent
}

function forcedSelfIntent(
    context: PreviewContext,
    selected: PrayerIntent,
    selectedId?: string
): PrayerIntent {
    if (
        (context.parameters.cost?.healingManaFraction ?? 0) <= 0 ||
        context.abilityId === 'pray_woven'
    ) {
        return selected
    }
    if (selectedId !== undefined && selected.mode === 'devotion') {
        return selected
    }
    return eligibleGift(context, context.player, 'restore')
        ? { mode: 'restore', targetId: context.player.id }
        : selected
}
function chooseIntent(
    context: PreviewContext,
    harmed: CharacterSnapshot[],
    selectedId: string | undefined
): PrayerIntent | undefined {
    if (selectedId !== undefined) {
        return selectedIntent(context, harmed, selectedId)
    }
    const { player } = context
    const ordered = orderedGiftCandidates(context)
    for (const mode of ['revive', 'restore'] as const) {
        const target = ordered.find((candidate) =>
            eligibleGift(context, candidate, mode)
        )
        if (target !== undefined) {
            return { mode, targetId: target.id }
        }
    }
    if (eligibleGift(context, player, 'restore')) {
        return { mode: 'restore', targetId: player.id }
    }
    const undead = harmed[0]
    if (undead !== undefined) {
        return {
            mode: context.parameters.harm ? 'harm' : 'ward',
            targetId: undead.id,
        }
    }
    const grave = nearbyGraves(context).sort((a, b) =>
        distanceOrder(context, a, b)
    )[0]
    if (grave !== undefined) {
        return graveIntent(grave.id)
    }
    return undefined
}
function selectedIntent(
    context: PreviewContext,
    harmed: CharacterSnapshot[],
    selectedId: string
): PrayerIntent | undefined {
    const grave = nearbyGraves(context).find(
        (candidate) => candidate.id === selectedId
    )
    if (grave !== undefined) {
        return graveIntent(grave.id)
    }
    const target = context.all.find((candidate) => candidate.id === selectedId)
    if (target === undefined) {
        return undefined
    }
    const roadPrayer = context.abilityId === 'pray_road'
    for (const mode of ['revive', 'restore'] as const) {
        if (eligibleGift(context, target, mode, roadPrayer)) {
            return { mode, targetId: target.id }
        }
    }
    return harmed.some((candidate) => candidate.id === selectedId)
        ? {
              mode: context.parameters.harm ? 'harm' : 'ward',
              targetId: selectedId,
          }
        : undefined
}

function graveIntent(id: string): PrayerIntent {
    return { mode: 'purify_grave', target: { kind: 'grave', id } }
}

/** A bounded visible preview; authoritative affordability and eligibility are rechecked on the server. */
type AddPreviewTarget = (id: string, mode: PreviewTarget['mode']) => void
function previewTargets(
    context: PreviewContext,
    intent: PrayerIntent,
    harmed: CharacterSnapshot[],
    selected: PrayerIntent,
    triage?: readonly TriageGift[]
): PreviewTarget[] {
    if (intent.mode === 'devotion') {
        return []
    }
    const mother = isMotherPrayer(context.abilityId)
    const areaKara =
        mother && selected.mode === 'harm' && selected.targetId === undefined
    const separateKara =
        mother &&
        context.parameters.harm &&
        (areaKara ||
            selected.mode === 'purify_grave' ||
            (triage !== undefined && selected.mode !== 'devotion'))
    const matching = mainPreviewTargets(context, intent, {
        selected,
        areaKara,
        harmed: separateKara ? [] : harmed,
        triage,
    })
    const limit = previewTargetLimit(context, intent.mode)
    if (!mother) {
        return matching.slice(0, limit)
    }
    const kara: PreviewTarget[] = separateKara
        ? harmed.map((target) => ({ id: target.id, mode: 'harm' }))
        : []
    return affordableMotherPreview(context, matching, limit, kara)
}

interface PreviewSelection {
    selected: PrayerIntent
    areaKara: boolean
    harmed: CharacterSnapshot[]
    triage: readonly TriageGift[] | undefined
}

function mainPreviewTargets(
    context: PreviewContext,
    intent: PrayerIntent,
    { selected, areaKara, harmed, triage }: PreviewSelection
): PreviewTarget[] {
    const result: PreviewTarget[] = []
    const add: AddPreviewTarget = (id, mode) => {
        if (!result.some((entry) => entry.id === id)) {
            result.push({ id, mode })
        }
    }
    if (
        (context.parameters.cost?.healingManaFraction ?? 0) > 0 &&
        eligibleGift(context, context.player, 'restore')
    ) {
        add(context.player.id, 'restore')
    }
    if (!areaKara) {
        addPrimaryTarget(intent, harmed, add)
        if (
            context.abilityId === 'pray_woven' ||
            selected.mode === intent.mode
        ) {
            addPrimaryTarget(selected, harmed, add)
        }
        addAdditionalTargets(context, harmed, add, triage)
    }
    return context.abilityId === 'pray_woven'
        ? result
        : result.filter((target) => target.mode === intent.mode)
}

function addPrimaryTarget(
    intent: Exclude<PrayerIntent, { mode: 'devotion' }>,
    harmed: CharacterSnapshot[],
    add: AddPreviewTarget
): void {
    if (intent.mode === 'devotion') {
        return
    }
    if (intent.mode === 'purify_grave') {
        add(intent.target.id, intent.mode)
    } else if (intent.targetId !== undefined) {
        add(intent.targetId, intent.mode)
    } else if (
        (intent.mode === 'harm' || intent.mode === 'ward') &&
        harmed[0] !== undefined
    ) {
        add(harmed[0].id, intent.mode)
    }
}
function addAdditionalTargets(
    context: PreviewContext,
    harmed: CharacterSnapshot[],
    add: AddPreviewTarget,
    triage?: readonly TriageGift[]
): void {
    if (triage !== undefined) {
        for (const target of triage) {
            add(target.id, target.mode)
        }
    } else {
        addNearbyGifts(context, add)
    }
    for (const target of harmed) {
        add(target.id, context.parameters.harm ? 'harm' : 'ward')
    }
    if (triage === undefined && context.options.automatic !== true) {
        for (const target of nearbyGraves(context)) {
            add(target.id, 'purify_grave')
        }
    }
}

function addNearbyGifts(context: PreviewContext, add: AddPreviewTarget): void {
    // Ash includes the caster in the same distance order as its other secondary candidates.
    const ash = context.abilityId === 'pray_grave'
    const ordered = orderedGiftCandidates(context, ash)
    for (const mode of ['revive', 'restore'] as const) {
        for (const target of ordered) {
            if (affordableGift(context, target, mode)) {
                add(target.id, mode)
            }
        }
    }
    if (!ash && eligibleGift(context, context.player, 'restore')) {
        add(context.player.id, 'restore')
    }
}
