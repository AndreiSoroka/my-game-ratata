import {
    type AdventureResourceNode,
    ARTISAN_STARS,
    type GameEventPayload,
    type GatherOperation,
    type Vector2,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import { hasStar } from './constellations'
import { effectiveMaxEnergy } from './effectiveResources'
import {
    fieldStrikeEvent,
    gatherResultText,
    successfulGatherEvents,
} from './harvestFeedback'
import {
    commitGatherYield,
    completeGatherOperation,
    gatheringTool,
    harvestOutputs,
    isFieldStrikeHarvest,
    operationMatches,
} from './harvestRules'
import { type HarvestDrops, recordFieldYield } from './harvestYield'
import { canAddInventoryItems, type InventoryItemInstance } from './inventory'
import { resetMartyrStreak } from './martyr'
export { STONE_REGROW_MS, stumpBounds, TREE_GROW_MS } from './harvestRules'
export type { HarvestDrops } from './harvestYield'

import { recordFieldWorkSwing } from './fieldWorkRecovery'
import { wearItem } from './itemDurability'
import type { NavigationService } from './navigation'
import { setNotice } from './notices'
import { resourceApproach, resourceReachable } from './resourcePlacement'
import { recordLifeWorkSpend } from './resourcePractice'
import { canPerformSkillAction } from './skillProgression'
import { parkCart } from './worldCart'

const workLocks = new WeakMap<GameCharacter, number>()
export interface GatherInspection {
    status: 'ready' | 'range' | 'cooldown' | 'energy' | 'stop'
    target?: Vector2
    reason?: string
    reasonCode?: 'energy' | 'capacity' | 'tool'
    tool?: InventoryItemInstance | undefined
}
export function workReady(
    actor: GameCharacter,
    state: PlayerAdventure,
    now: number
): boolean {
    return canPerformSkillAction(actor, now) && now >= state.gatherAllowedAt
}
export function inspectGather(
    actor: GameCharacter,
    state: PlayerAdventure,
    node: AdventureResourceNode,
    operation: GatherOperation,
    now: number,
    navigation?: NavigationService
): GatherInspection {
    const stop = (
        reason: string,
        reasonCode?: GatherInspection['reasonCode']
    ): GatherInspection => ({
        status: 'stop',
        reason,
        ...(reasonCode === undefined ? {} : { reasonCode }),
    })
    if (
        !gatherActorAvailable(actor, node, now) ||
        navigation === undefined ||
        node.bounds === undefined
    ) {
        return stop('Сейчас работать с этим ресурсом нельзя.')
    }
    if (!operationMatches(node, operation)) {
        return stop('Этот источник уже изменился или исчерпан.')
    }
    const work = gatheringTool(actor, node, operation)
    if (work === undefined) {
        return stop(missingToolText(actor, operation), 'tool')
    }
    const energyRefusal = workEnergyRefusal(
        actor,
        work.energy,
        isFieldStrikeHarvest(node, operation)
    )
    if (energyRefusal !== undefined) {
        return stop(energyRefusal, 'energy')
    }
    if (
        !canAddInventoryItems(actor.inventory, harvestOutputs(node, operation))
    ) {
        return stop(
            'В рюкзаке нет места для всей добычи. Ресурс и инструмент сохранены.',
            'capacity'
        )
    }
    if (resourceReachable(actor, node.bounds, navigation)) {
        return inspectNearbyWork(actor, state, now, work)
    }
    const target = resourceApproach(actor, node.bounds, navigation, 240)
    return target === undefined
        ? stop('Ресурс не виден или к нему нет подхода.')
        : { status: 'range', target }
}

function workEnergyRefusal(
    actor: GameCharacter,
    paid: number,
    fieldStrike: boolean
): string | undefined {
    if (actor.energy >= paid) {
        return undefined
    }
    if (!fieldStrike) {
        return requiredEnergyText(paid)
    }
    return effectiveMaxEnergy(actor) < paid
        ? 'Не хватает максимального запаса сил для работы.'
        : undefined
}

function inspectNearbyWork(
    actor: GameCharacter,
    state: PlayerAdventure,
    now: number,
    work: NonNullable<ReturnType<typeof gatheringTool>>
): GatherInspection {
    if (now < state.gatherAllowedAt || actor.isActionLocked(now)) {
        return { status: 'cooldown' }
    }
    return actor.energy < work.energy
        ? {
              status: 'energy',
              reason: requiredEnergyText(work.energy),
              reasonCode: 'energy',
          }
        : { status: 'ready', tool: work.tool }
}

function requiredEnergyText(energy: number): string {
    return `Для работы нужно ${String(energy)} сил.`
}

function missingToolText(
    actor: GameCharacter,
    operation: GatherOperation
): string {
    const toolName =
        operation === 'clear_stump' ? 'топор' : 'подходящий инструмент'
    const place = hasStar(actor, ARTISAN_STARS.root)
        ? 'в руке или рюкзаке'
        : 'в руке'
    return `Нужен исправный ${toolName} ${place}.`
}

export function resolveGather(
    actor: GameCharacter,
    state: PlayerAdventure,
    node: AdventureResourceNode,
    now: number,
    navigation?: NavigationService,
    drops?: HarvestDrops,
    operation: GatherOperation = 'harvest'
): GameEventPayload[] {
    const check = inspectGather(actor, state, node, operation, now, navigation)
    if (check.status !== 'ready') {
        return rejectWork(
            state,
            check.reason ?? 'Подойди к ресурсу или дождись следующего удара.'
        )
    }
    const work = gatheringTool(actor, node, operation)
    if (work === undefined) {
        return []
    }
    const portion = commitGatherYield(actor, node, operation, drops?.random)
    if (portion === undefined) {
        return rejectWork(state, 'В рюкзаке нет места для всей добычи.')
    }
    parkCart(actor)
    const { complete, outputs } = portion
    resetMartyrStreak(actor)
    recordLifeWorkSpend(actor, actor.drainEnergy(work.energy), now)
    workAnimation(actor, state, now, work.duration)
    const collisionBounds = node.collisionBounds
    const broken =
        work.tool === undefined ? false : wearItem(work.tool, work.wear)
    const fieldStrike = isFieldStrikeHarvest(node, operation)
    let strike: GameEventPayload | undefined
    if (fieldStrike) {
        recordFieldWorkSwing(actor, now, work.duration)
        strike = fieldStrikeEvent(actor, node, complete, outputs.length > 0)
    }
    if (complete) {
        completeGatherOperation(node, operation, now)
    }
    const text = setNotice(
        state,
        gatherResultText(node, operation, outputs, complete, broken)
    )
    const events = successfulGatherEvents(
        actor,
        node,
        outputs,
        text,
        collisionBounds
    )
    if (strike !== undefined) {
        if (outputs.length > 0) {
            events.push(...recordFieldYield(actor, node, now, drops))
        }
        events.push(strike)
    }
    return events
}

export function rejectWork(
    state: PlayerAdventure,
    text: string
): GameEventPayload[] {
    setNotice(state, text)
    return []
}
export function releaseWorkLock(actor: GameCharacter): void {
    if (actor.actionLockUntil === workLocks.get(actor)) {
        actor.actionLockUntil = 0
    }
    workLocks.delete(actor)
}
export function workAnimation(
    actor: GameCharacter,
    state: PlayerAdventure,
    now: number,
    duration: number
): void {
    state.gatherAllowedAt = now + duration
    actor.setMoveInput({ x: 0, y: 0 })
    actor.clearPath()
    const prior = actor.actionLockUntil
    actor.lockAction(now, duration)
    if (actor.actionLockUntil > prior) {
        workLocks.set(actor, actor.actionLockUntil)
    }
    actor.setAnimation('attack', now, 400)
}

function gatherActorAvailable(
    actor: GameCharacter,
    node: AdventureResourceNode,
    now: number
): boolean {
    return (
        actor.alive &&
        !actor.tags.has('offline') &&
        !actor.tags.has('state.retired') &&
        actor.stunUntil <= now &&
        actor.locationId === node.locationId
    )
}
