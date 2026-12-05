import {
    FARM_ACTION_COOLDOWN_MS,
    FARM_INTERACTION_RANGE,
    FARM_SOW_SEEDS,
    type FarmClientMessage,
    type FarmPlotSnapshot,
    type GameEventPayload,
    type Vector2,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import { recordFarmPractice } from './farmingPractice'
import {
    farmGrowthDuration,
    farmSowDuration,
    farmSowEnergy,
} from './farmParameters'
import { consumeInventoryItems } from './inventory'
import { canConsumeInventoryItems } from './inventoryStacks'
import { resetMartyrStreak } from './martyr'
import { distance } from './math'
import type { NavigationService } from './navigation'
import { setAuthoredNotice } from './notices'
import { recordLifeWorkSpend } from './resourcePractice'
import { canPerformSkillAction } from './skillProgression'
import { parkCart } from './worldCart'

export interface FarmSowReceipt {
    readonly plotId: string
    readonly completesAt: number
    state: 'pending' | 'completed' | 'interrupted'
}

interface PendingSow {
    actor: GameCharacter
    state: PlayerAdventure
    plot: FarmPlotSnapshot
    message: FarmClientMessage
    receipt: FarmSowReceipt
    origin: Vector2
    energy: number
    growMs: number
    interrupt: () => void
}

const sowCost = { wheat_seed: FARM_SOW_SEEDS }

export type FarmContinuation = (
    actor: GameCharacter,
    message: FarmClientMessage,
    receipt: FarmSowReceipt,
    now: number
) => boolean

export class FarmSowing {
    private readonly pending = new Map<string, PendingSow>()

    public constructor(private readonly onSown: (plotId: string) => void) {}

    public forActor(actor: GameCharacter): FarmSowReceipt | undefined {
        for (const sow of this.pending.values()) {
            if (sow.actor === actor) {
                return sow.receipt
            }
        }
        return undefined
    }

    public until(plotId: string): number | undefined {
        return this.pending.get(plotId)?.receipt.completesAt
    }

    public advance(
        now: number,
        allowed: FarmContinuation,
        navigationFor?: (locationId: string) => NavigationService
    ): GameEventPayload[] {
        const events: GameEventPayload[] = []
        for (const sow of this.pending.values()) {
            if (
                !canContinue(sow, now, navigationFor) ||
                !allowed(sow.actor, sow.message, sow.receipt, now)
            ) {
                sow.interrupt()
            } else if (now >= sow.receipt.completesAt) {
                this.releaseSow(sow)
                const event = this.complete(sow, now)
                if (event !== undefined) {
                    events.push(event)
                }
            }
        }
        return events
    }

    private complete(
        { actor, plot, receipt, state, energy, growMs }: PendingSow,
        now: number
    ): GameEventPayload | undefined {
        receipt.state = 'interrupted'
        if (!canPerformSkillAction(actor, now) || plot.phase !== 'bare') {
            setAuthoredNotice(state, 'farm.sowingInterrupted')
            return undefined
        }
        if (actor.energy < energy) {
            setAuthoredNotice(state, 'notice.farmEnergy', { energy })
            return undefined
        }
        if (!consumeInventoryItems(actor.inventory, sowCost)) {
            setAuthoredNotice(state, 'farm.seedRequired')
            return undefined
        }
        recordLifeWorkSpend(actor, actor.drainEnergy(energy), now)
        resetMartyrStreak(actor)
        plot.phase = 'growing'
        plot.readyAt = now + growMs
        state.gatherAllowedAt = now + FARM_ACTION_COOLDOWN_MS
        this.onSown(plot.id)
        receipt.state = 'completed'
        recordFarmPractice(actor, 'sow')
        setAuthoredNotice(state, 'farm.sown', {
            energy,
            seconds: growMs / 1000,
        })
        return { actorId: actor.id, plotId: plot.id, kind: 'farm_sow' }
    }

    public start(
        actor: GameCharacter,
        state: PlayerAdventure,
        plot: FarmPlotSnapshot,
        message: FarmClientMessage,
        now: number
    ): void {
        if (plot.phase !== 'bare') {
            setAuthoredNotice(state, 'notice.plotAlreadySown')
            return
        }
        if (this.pending.has(plot.id)) {
            setAuthoredNotice(state, 'farm.sowingBusy')
            return
        }
        const energy = farmSowEnergy(actor)
        if (actor.energy < energy) {
            setAuthoredNotice(state, 'notice.farmEnergy', { energy })
            return
        }
        if (!canConsumeInventoryItems(actor.inventory, sowCost)) {
            setAuthoredNotice(state, 'farm.seedRequired')
            return
        }
        const duration = farmSowDuration(actor)
        const receipt: FarmSowReceipt = {
            plotId: plot.id,
            completesAt: now + duration,
            state: 'pending',
        }
        const sow: PendingSow = {
            actor,
            state,
            plot,
            message,
            receipt,
            origin: { ...actor.position },
            energy,
            growMs: farmGrowthDuration(actor),
            interrupt: () => {
                this.releaseSow(sow)
                receipt.state = 'interrupted'
                setAuthoredNotice(state, 'farm.sowingInterrupted')
            },
        }
        actor.interruptWork?.()
        parkCart(actor)
        actor.clearPath()
        actor.setMoveInput({ x: 0, y: 0 })
        actor.lockAction(now, duration)
        actor.interruptWork = sow.interrupt
        this.pending.set(plot.id, sow)
        setAuthoredNotice(state, 'farm.sowing', { seconds: duration / 1000 })
    }

    private releaseSow({ actor, plot, receipt, interrupt }: PendingSow): void {
        this.pending.delete(plot.id)
        if (actor.interruptWork === interrupt) {
            actor.interruptWork = undefined
        }
        if (actor.actionLockUntil === receipt.completesAt) {
            actor.actionLockUntil = 0
        }
    }
}

function canContinue(
    { actor, origin, plot }: PendingSow,
    now: number,
    navigationFor?: (locationId: string) => NavigationService
): boolean {
    const input = actor.getMoveInput()
    return (
        actor.alive &&
        !actor.tags.has('offline') &&
        !actor.tags.has('state.retired') &&
        actor.stunUntil <= now &&
        distance(actor.position, origin) <= 1e-8 &&
        !actor.hasPath() &&
        input.x === 0 &&
        input.y === 0 &&
        canReachPlot(actor, plot, navigationFor?.(plot.locationId))
    )
}

export function canReachPlot(
    actor: GameCharacter,
    plot: FarmPlotSnapshot | undefined,
    navigation?: NavigationService
): plot is FarmPlotSnapshot {
    return (
        actor.locationId === plot?.locationId &&
        distance(actor.position, plot.position) <= FARM_INTERACTION_RANGE &&
        (navigation === undefined ||
            navigation.hasLineOfSight(actor.position, plot.position))
    )
}
