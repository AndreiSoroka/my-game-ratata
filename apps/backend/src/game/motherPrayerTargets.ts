import {
    ABILITY_DEFINITIONS,
    type MotherPrayerCandidate,
    type PrayerActionId,
    type PrayerIntent,
    type Vector2,
} from '@my-game-ratata/contracts'

import type { AbilityContext } from './abilityContext'
import type { GameCharacter } from './character'
import { canObserveRoomCharacter } from './characterSight'
import { canUseCombat } from './combatPermission'
import { constellationModifiers } from './constellationModifiers'
import { hasStar } from './constellations'
import { canPurifyGrave } from './gravePrayer'
import { distance } from './math'
import { prayerTargetNearby, validPrayerIntent } from './prayerContext'

export type MotherPrayerTarget = MotherPrayerCandidate
export interface MotherTargetSelection {
    ordered: MotherPrayerTarget[]
    chosen: MotherPrayerTarget | undefined
    kara: MotherPrayerTarget[]
}
export interface MotherTargetBudget {
    mana: number
    maxMana: number
    lastLight: boolean
    selfId: string
    limit: number
}
export interface MotherPrayerOptions {
    priority?: boolean
    automatic?: boolean
}

/** Priority casts rank party support before nearby allies and keep deterministic ties. */
export function motherPrayerCandidates(
    actor: GameCharacter,
    context: AbilityContext,
    action: PrayerActionId,
    priority = false
): MotherPrayerTarget[] {
    const ordered = [
        ...new Map(
            [...context.characters, actor].map((target) => [target.id, target])
        ).values(),
    ].sort((a, b) => byDistance(actor.position, a, b))
    const fallen = allyTargets(actor, context, action, ordered, 'revive')
    const wounded = allyTargets(
        actor,
        context,
        action,
        priority ? [...ordered].sort(byHealthPercent) : ordered,
        'restore',
        priority
    )
    if (priority) {
        const party = (target: MotherPrayerTarget): boolean =>
            target.id === actor.id ||
            context.sameParty?.(actor.id, target.id) === true
        return [
            ...fallen.filter(party),
            ...wounded.filter(party),
            ...fallen.filter((target) => !party(target)),
            ...wounded.filter((target) => !party(target)),
            ...undeadTargets(actor, context, action, ordered),
            ...graveTargets(actor, context),
        ]
    }
    const targets = [...fallen, ...wounded]
    if (
        validPrayerIntent(
            actor,
            { mode: 'restore', targetId: actor.id },
            context,
            action
        )
    ) {
        targets.push({ kind: 'restore', id: actor.id })
    }
    return [
        ...targets,
        ...undeadTargets(actor, context, action, ordered),
        ...graveTargets(actor, context),
    ]
}

export function selectMotherPrayerTargets(
    actor: GameCharacter,
    intent: PrayerIntent,
    context: AbilityContext,
    action: PrayerActionId,
    lastLight: boolean,
    options: MotherPrayerOptions
): MotherTargetSelection | undefined {
    const candidates = motherPrayerCandidates(
        actor,
        context,
        action,
        options.priority
    ).filter(
        (target) =>
            target.kind !== 'purify_grave' ||
            (options.priority !== true && options.automatic !== true) ||
            (intent.mode === 'purify_grave' && intent.target.id === target.id)
    )
    const chosen = targetForIntent(intent, candidates)
    if (intent.mode !== 'devotion' && chosen === undefined) {
        return undefined
    }
    const separateKara = usesSeparateKara(
        intent,
        lastLight,
        options.priority === true
    )
    const areaKara = separateKara && intent.mode === 'harm'
    const kara =
        separateKara && canUseCombat(actor)
            ? candidates.filter((target) => target.kind === 'harm')
            : []
    const main = separateKara
        ? candidates.filter((target) => target.kind !== 'harm')
        : candidates
    const ordered = orderMainTargets(
        actor,
        action,
        main,
        areaKara ? undefined : chosen,
        lastLight
    )
    return ordered === undefined ? undefined : { ordered, chosen, kara }
}

function usesSeparateKara(
    intent: PrayerIntent,
    lastLight: boolean,
    priority: boolean
): boolean {
    return intent.mode === 'harm'
        ? intent.targetId === undefined
        : intent.mode === 'purify_grave' ||
              (priority && (intent.mode !== 'devotion' || lastLight))
}

function orderMainTargets(
    actor: GameCharacter,
    action: PrayerActionId,
    candidates: readonly MotherPrayerTarget[],
    chosen: MotherPrayerTarget | undefined,
    lastLight: boolean
): MotherPrayerTarget[] | undefined {
    const ordered: MotherPrayerTarget[] = []
    if (lastLight) {
        const self = candidates.find(
            (target) => target.kind === 'restore' && target.id === actor.id
        )
        if (self === undefined) {
            return undefined
        }
        ordered.push(self)
    }
    const mixed = action === 'pray_woven'
    const kind = lastLight ? 'restore' : chosen?.kind
    if (chosen !== undefined && (mixed || chosen.kind === kind)) {
        ordered.push(chosen)
    }
    if (chosen !== undefined || lastLight) {
        ordered.push(
            ...candidates.filter((target) => mixed || target.kind === kind)
        )
    }
    return ordered
}

/** Read-only affordable target allocation; an unaffordable mandatory self-heal rejects the action. */
export function affordableMotherPrayerTargets(
    ordered: readonly MotherPrayerTarget[],
    budget: MotherTargetBudget
): { targets: MotherPrayerTarget[]; manaCost: number } | undefined {
    const targets: MotherPrayerTarget[] = []
    const seen = new Set<string>()
    let remaining = budget.mana
    let manaCost = 0
    for (const target of ordered) {
        if (targets.length >= budget.limit) {
            break
        }
        const key = `${target.kind === 'purify_grave' ? 'grave' : 'character'}:${target.id}`
        if (seen.has(key)) {
            continue
        }
        seen.add(key)
        const cost =
            budget.lastLight && target.kind === 'restore'
                ? budget.maxMana * 0.3
                : ABILITY_DEFINITIONS.pray.mana
        if (remaining + 1e-9 < cost) {
            if (budget.lastLight && target.id === budget.selfId) {
                return undefined
            }
            continue
        }
        remaining -= cost
        manaCost += cost
        targets.push(target)
    }
    return { targets, manaCost }
}

function allyTargets(
    actor: GameCharacter,
    context: AbilityContext,
    action: PrayerActionId,
    ordered: readonly GameCharacter[],
    kind: 'restore' | 'revive',
    includeSelf = false
): MotherPrayerTarget[] {
    return ordered
        .filter(
            (target) =>
                (includeSelf || kind !== 'restore' || target.id !== actor.id) &&
                validPrayerIntent(
                    actor,
                    { mode: kind, targetId: target.id },
                    context,
                    action
                )
        )
        .map((target) => ({ kind, id: target.id }))
}
function undeadTargets(
    actor: GameCharacter,
    context: AbilityContext,
    action: PrayerActionId,
    ordered: readonly GameCharacter[]
): MotherPrayerTarget[] {
    const harm = hasStar(actor, 'prayer.harm')
    if (!harm && constellationModifiers(actor).prayerWardRank <= 0) {
        return []
    }
    return ordered
        .filter(
            (target) =>
                target.id !== actor.id &&
                target.alive &&
                target.creatureType === 'undead' &&
                prayerTargetNearby(actor, target, context, action) &&
                canObserveRoomCharacter(
                    actor,
                    target,
                    context.navigation,
                    context.now
                )
        )
        .map((target) => ({ kind: harm ? 'harm' : 'ward', id: target.id }))
}
function byHealthPercent(a: GameCharacter, b: GameCharacter): number {
    return a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp)
}
function graveTargets(
    actor: GameCharacter,
    context: AbilityContext
): MotherPrayerTarget[] {
    return (context.graves?.list(actor.locationId) ?? [])
        .filter((grave) => canPurifyGrave(actor, grave.id, context))
        .sort((a, b) => byDistance(actor.position, a, b))
        .map((grave) => ({ kind: 'purify_grave', id: grave.id }))
}
function byDistance(
    origin: Vector2,
    a: { id: string; position: Vector2 },
    b: { id: string; position: Vector2 }
): number {
    const delta = distance(origin, a.position) - distance(origin, b.position)
    return delta === 0 ? a.id.localeCompare(b.id) : delta
}
function targetForIntent(
    intent: PrayerIntent,
    candidates: readonly MotherPrayerTarget[]
): MotherPrayerTarget | undefined {
    if (intent.mode === 'devotion') {
        return undefined
    }
    const id =
        intent.mode === 'purify_grave' ? intent.target.id : intent.targetId
    return candidates.find(
        (target) =>
            target.kind === intent.mode &&
            (id === undefined || target.id === id)
    )
}
