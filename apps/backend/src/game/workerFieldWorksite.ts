import {
    type AdventureResourceNode,
    type Vector2,
    WORLD_LOCATION_DEFINITIONS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import {
    stopFieldWorkEnergyWait,
    waitForFieldWorkEnergy,
} from './fieldWorkRecovery'
import type { GatherInspection } from './harvestWork'
import { resourceApproach, resourceReachable } from './resourcePlacement'
import type { GameRoom } from './room'
import { recordWorkerActivity } from './workerActivityState'
import {
    completedResourceWork,
    executeWorkerAdventure,
    workerDecisionMs,
} from './workerCommands'
import { hasNoRoute } from './workerFarm'
import { WorkerGrovePlanting } from './workerGrovePlanting'
import { sourceCost, stop, WorkerFieldRoute } from './workerNavigation'
import type { FieldSupplierJob, FieldWorkMaterial } from './workerSupplies'

const retryDelay = 5_000
const locationOrder = new Map(
    WORLD_LOCATION_DEFINITIONS.map(({ id }, index) => [id, index])
)
type WorksiteOutcome =
    'working' | 'travel' | 'depleted' | 'no_source' | 'bag_full'

const worksiteText = {
    wood: {
        search: 'Ищу доступный лесной участок.',
        work: 'Выхожу на лесной участок за древесиной.',
    },
    stone: {
        search: 'Ищу доступную залежь камня.',
        work: 'Выхожу на участок за камнем.',
    },
    iron_ore: {
        search: 'Ищу доступную жилу железной руды.',
        work: 'Иду к руднику за железной рудой.',
    },
} as const

export class WorkerFieldWorksite {
    public selected: AdventureResourceNode | undefined
    private approachPoint: Vector2 | undefined
    private readonly route = new WorkerFieldRoute()
    private readonly unreachable = new Map<string, number>()
    private nextSearchAt = 0
    private readonly planting: WorkerGrovePlanting | undefined

    public constructor(private readonly job: FieldSupplierJob) {
        this.planting =
            job === 'lumberjack' ? new WorkerGrovePlanting() : undefined
    }

    public clearWorksite(): void {
        this.selected = undefined
        this.approachPoint = undefined
    }

    public gather(
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        material?: FieldWorkMaterial
    ): WorksiteOutcome {
        const service = room.adventureForWorkers()
        if (
            this.selected === undefined &&
            material !== undefined &&
            now >= this.nextSearchAt
        ) {
            this.selected = this.select(actor, room, material, now)
            this.nextSearchAt =
                this.selected === undefined ? now + retryDelay : now
        }
        const target = this.selected
        if (target === undefined) {
            if (material !== undefined && material !== 'iron_ore') {
                wait(actor, now, 'unavailable', worksiteText[material].search)
            }
            return 'no_source'
        }
        const live = service.resourceSnapshot(target.locationId, target.id)[0]
        if (live === undefined || live.remaining <= 0) {
            this.clearWorksite()
            return 'depleted'
        }
        recordWorkerActivity(
            actor,
            {
                reason: 'working',
                text: worksiteText[workMaterial(live)].work,
                intent: 'work',
                worksite: {
                    kind: 'resource',
                    sourceId: live.id,
                    locationId: live.locationId,
                    position: live.position,
                },
            },
            now
        )
        if (!this.approach(actor, room, live, now)) {
            return actor.hasPath() ? 'travel' : 'working'
        }
        return this.strike(actor, room, live, now)
    }

    private strike(
        actor: GameCharacter,
        room: GameRoom,
        node: AdventureResourceNode,
        now: number
    ): WorksiteOutcome {
        if (node.source !== undefined) {
            const check = room
                .adventureForWorkers()
                .inspectGather(
                    actor,
                    node.id,
                    'harvest',
                    now,
                    room.navigationFor(actor)
                )
            if (check.status !== 'ready') {
                return this.handleInspection(actor, node, check, now)
            }
        }
        const result = executeWorkerAdventure(
            actor,
            room,
            { type: 'gather', nodeId: node.id },
            now
        )
        if (!result.accepted) {
            return 'no_source'
        }
        return node.source !== undefined &&
            node.remaining === 1 &&
            completedResourceWork(node, result)
            ? 'depleted'
            : 'working'
    }

    private handleInspection(
        actor: GameCharacter,
        node: AdventureResourceNode,
        check: GatherInspection,
        now: number
    ): WorksiteOutcome {
        if (check.status === 'energy') {
            waitForFieldWorkEnergy(actor, this.job, now, workerDecisionMs)
            wait(actor, now, 'break', check.reason ?? 'Восстанавливаю силы.')
            return 'working'
        }
        stopFieldWorkEnergyWait(actor, this.job, now)
        if (check.reasonCode === 'capacity') {
            wait(
                actor,
                now,
                'bag',
                check.reason ?? 'В сумке нет места для добычи.'
            )
            return 'bag_full'
        }
        if (check.status === 'range') {
            this.skip(node, now)
        } else if (check.status === 'stop') {
            wait(
                actor,
                now,
                'unavailable',
                check.reason ?? 'Добыча сейчас недоступна.'
            )
        }
        return 'working'
    }

    private approach(
        actor: GameCharacter,
        room: GameRoom,
        node: AdventureResourceNode,
        now: number
    ): boolean {
        const navigation = room.navigationFor(actor)
        const bounds =
            node.locationId === actor.locationId ? node.bounds : undefined
        if (
            bounds !== undefined &&
            resourceReachable(actor, bounds, navigation)
        ) {
            stop(actor)
            return true
        }
        const point =
            bounds === undefined
                ? node.position
                : this.localApproach(actor, node, navigation)
        if (
            point !== undefined &&
            this.route.advance(
                actor,
                room,
                { ...node, position: point },
                bounds === undefined ? 36 : 2,
                now
            )
        ) {
            return true
        }
        if (point === undefined || hasNoRoute(actor)) {
            stop(actor)
            this.skip(node, now)
        }
        return false
    }

    private localApproach(
        actor: GameCharacter,
        node: AdventureResourceNode,
        navigation: ReturnType<GameRoom['navigationFor']>
    ) {
        if (
            node.bounds !== undefined &&
            (this.approachPoint === undefined || !actor.hasPath())
        ) {
            this.approachPoint = resourceApproach(
                actor,
                node.bounds,
                navigation
            )
        }
        return this.approachPoint
    }

    private skip(node: AdventureResourceNode, now: number): void {
        this.unreachable.set(node.id, now + retryDelay)
        this.clearWorksite()
    }

    private select(
        actor: GameCharacter,
        room: GameRoom,
        material: FieldWorkMaterial,
        now: number
    ): AdventureResourceNode | undefined {
        for (const [id, retryAt] of this.unreachable) {
            if (now >= retryAt) {
                this.unreachable.delete(id)
            }
        }
        const service = room.adventureForWorkers()
        return service.selectResourceSnapshot(
            (node) =>
                locationOrder.has(node.locationId) &&
                node.kind === material &&
                (this.job === 'lumberjack' || node.source === 'stone') &&
                node.remaining > 0 &&
                (node.phase === 'ready' || node.phase === undefined) &&
                !this.unreachable.has(node.id)
                    ? sourceCost(actor, node)
                    : Infinity,
            (first, second) =>
                (locationOrder.get(first.locationId) ?? Infinity) -
                (locationOrder.get(second.locationId) ?? Infinity)
        )
    }

    public plant(actor: GameCharacter, room: GameRoom, now: number): boolean {
        return this.planting?.advance(actor, room, this.selected, now) ?? false
    }
}

function workMaterial(node: AdventureResourceNode): FieldWorkMaterial {
    if (node.kind === 'iron_ore' || node.kind === 'wood') {
        return node.kind
    }
    return 'stone'
}

function wait(
    actor: GameCharacter,
    now: number,
    reason: 'bag' | 'break' | 'unavailable',
    text: string
): void {
    stop(actor)
    recordWorkerActivity(actor, { reason, text, intent: 'wait' }, now)
}
