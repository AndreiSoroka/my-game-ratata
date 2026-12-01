import {
    type PrayerActionId,
    type PrayerMode,
    type PrayerParametersSnapshot,
    type PrayerPreview,
    prayerSchoolId,
} from './abilities'
import { ABILITY_DEFINITIONS } from './abilities'
import { ASH_RULES } from './ash'
import { authoredPhrase, type AuthoredTextKey } from './authoredText'
import type { CharacterSnapshot } from './index'
import {
    PRAYER_SCHOOL_DEFINITIONS,
    prayerManaCost,
    profileForPrayer,
} from './prayer'
import {
    ashHealHpAvailable,
    ashHealSpendsCasterHp,
} from './prayerPreviewEligibility'
import { previewModeGeometry } from './prayerPreviewParameters'
import {
    choosePrayerPreviewTargets,
    type PrayerPreviewOptions,
    type PreviewContext,
} from './prayerPreviewTargets'
export type { PrayerPreviewOptions } from './prayerPreviewTargets'

export type PrayerUnavailableKey = Extract<
    AuthoredTextKey,
    `prayer.preview.${string}`
>

export function prayerPreviewRefusal(key: PrayerUnavailableKey | null) {
    if (key === null) {
        return { unavailableReason: null }
    }
    const { text, textMessage } = authoredPhrase(key)
    return { unavailableReason: text, unavailableReasonMessage: textMessage }
}
/** Estimate from the visible snapshots. The server validates the cast before spending. */
export function previewPrayerFromSnapshots(
    player: CharacterSnapshot,
    characters: readonly CharacterSnapshot[],
    selectedTargetId?: string,
    options: PrayerPreviewOptions = {}
): PrayerPreview {
    const abilityId = options.abilityId ?? 'pray'
    const context: PreviewContext = {
        player,
        abilityId,
        parameters: snapshotPrayerParameters(player, abilityId),
        options,
        profile: profileForPrayer(abilityId),
        all: [
            ...new Map(
                [...characters, player].map((target) => [target.id, target])
            ).values(),
        ],
    }
    if (
        selectedTargetId !== undefined &&
        options.triage !== true &&
        options.graves?.some((grave) => grave.id === selectedTargetId) ===
            true &&
        !PRAYER_SCHOOL_DEFINITIONS[prayerSchoolId(abilityId)].canPurify
    ) {
        return {
            abilityId,
            intent: null,
            manaCost: context.parameters.manaCost,
            radius: context.parameters.radius,
            durationMs: context.parameters.durationMs,
            harmfulTargets: 0,
            includesSelf: false,
            includesAllies: false,
            ...prayerPreviewRefusal('prayer.preview.cannotCleanse'),
        }
    }
    const { intent, targets, harmed } = choosePrayerPreviewTargets(
        context,
        selectedTargetId
    )
    const spendsCasterHp =
        abilityId === 'pray_grave' &&
        intent.mode === 'restore' &&
        context.all.some(
            (target) =>
                targets.some(({ id }) => id === target.id) &&
                ashHealSpendsCasterHp(context, target, intent.mode)
        )
    return {
        abilityId,
        intent,
        manaCost: previewManaCost(context, intent.mode, targets.length),
        ...(spendsCasterHp ? { spendsCasterHp } : {}),
        ...(context.parameters.cost === undefined
            ? {}
            : { cost: context.parameters.cost }),
        targetCount: targets.length,
        ...previewParameters(context, intent.mode),
        harmfulTargets: harmed.length,
        harmfulTargetIds: harmed.map((target) => target.id),
        includesSelf: harmed.some((target) => target.id === player.id),
        includesAllies: harmed.some(
            (target) =>
                target.id !== player.id &&
                (target.relationship === undefined
                    ? target.faction === player.faction
                    : target.relationship === 'friendly')
        ),
        ...prayerPreviewRefusal(
            previewUnavailableReason(
                context,
                intent.mode,
                spendsCasterHp,
                selectedTargetId
            )
        ),
    }
}
function previewManaCost(
    context: PreviewContext,
    mode: PrayerMode,
    targetCount: number
): number {
    if (mode === 'devotion') {
        if (
            context.options.automatic === true &&
            context.options.triage === true
        ) {
            return 0
        }
        return context.parameters.hasAuras === true ||
            (context.parameters.cost?.healingManaFraction ?? 0) > 0
            ? context.parameters.manaCost
            : 0
    }
    if (
        context.abilityId === 'pray_grave' &&
        mode === 'restore' &&
        targetCount === 2
    ) {
        return context.parameters.manaCost + ASH_RULES.extraHealMana
    }
    return mode === 'revive'
        ? prayerManaCost(mode, context.abilityId)
        : context.parameters.manaCost
}
function previewUnavailableReason(
    context: PreviewContext,
    mode: PrayerMode,
    spendsCasterHp: boolean,
    selectedId?: string
): PrayerUnavailableKey | null {
    return context.options.triage !== true &&
        selectedId !== undefined &&
        selectedId !== context.player.id &&
        mode === 'devotion'
        ? 'prayer.preview.targetUnavailable'
        : unavailableReason(
              context.player,
              mode,
              context.abilityId,
              spendsCasterHp
          )
}
function unavailableReason(
    player: CharacterSnapshot,
    mode: PrayerMode,
    abilityId: PrayerActionId,
    spendsCasterHp: boolean
): PrayerUnavailableKey | null {
    if (player.abilities?.known.includes(abilityId) !== true) {
        return 'prayer.preview.notLearned'
    }
    if (
        !player.alive ||
        player.cooldowns.stunMsLeft > 0 ||
        player.abilities.casting !== null
    ) {
        return 'prayer.preview.cannotPray'
    }
    if ((player.abilities.cooldowns[abilityId] ?? 0) > 0) {
        return 'prayer.preview.cooldown'
    }
    if (player.resourceChecks?.prayers[abilityId][mode] !== 'ready') {
        return 'prayer.preview.mana'
    }
    return spendsCasterHp && !ashHealHpAvailable(player)
        ? 'prayer.preview.ashHealHp'
        : null
}

function previewParameters(context: PreviewContext, mode: PrayerMode) {
    const geometry = previewModeGeometry(context, mode)
    return {
        radius: geometry.radius,
        durationMs:
            mode === 'devotion' &&
            context.parameters.hasAuras !== true &&
            (context.parameters.cost?.healingManaFraction ?? 0) <= 0
                ? 400
                : geometry.durationMs,
    }
}

export function snapshotPrayerParameters(
    player: CharacterSnapshot,
    abilityId: PrayerActionId
): PrayerParametersSnapshot {
    return (
        player.abilities?.prayers?.[abilityId] ??
        (abilityId === 'pray' ? player.abilities?.prayer : undefined) ?? {
            radius: ABILITY_DEFINITIONS[abilityId].range,
            durationMs: ABILITY_DEFINITIONS[abilityId].windupMs,
            manaCost: ABILITY_DEFINITIONS[abilityId].mana,
            area: false,
            harm: false,
            ...(abilityId === 'pray_road'
                ? { energyRecoveryRadius: ABILITY_DEFINITIONS.pray_road.range }
                : {}),
        }
    )
}
