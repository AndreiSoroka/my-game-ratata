import {
    type AdventureResourceNode,
    HERB_ITEM_IDS,
    type Vector2,
} from '@my-game-ratata/contracts'

import { resourceInteractionRange } from './adventureResources'
import type { GameCharacter } from './character'
import { herbRank, knowsHerbalism, maximumHerbYield } from './herbalism'
import { canGatherNode } from './herbHarvest'
import { canAddInventoryItems } from './inventory'
import { visibleBuildingPoint } from './mapBuildings'
import { distance } from './math'
import type { NavigationService } from './navigation'
import type { GameRoom } from './room'
import { executeWorkerAdventure, workerDecisionMs } from './workerCommands'

interface HerbDetour {
    nodeId: string
    locationId: string
    deathSequence: number
    path: Vector2[]
    end: Vector2
    expiresAt: number
}

export class WorkerHerbForaging {
    private detour: HerbDetour | undefined
    private lastStop: { locationId: string; position: Vector2 } | undefined

    public consider(actor: GameCharacter, room: GameRoom, now: number): void {
        if (!actor.hasPath() || !canCarryHarvest(actor)) {
            return
        }
        const navigation = room.navigationFor(actor)
        const tileSize = Math.min(
            navigation.grid.tileWidth,
            navigation.grid.tileHeight
        )
        if (
            this.lastStop?.locationId === actor.locationId &&
            distance(this.lastStop.position, actor.position) < tileSize
        ) {
            return
        }
        const service = room.adventureForWorkers()
        const candidates = visibleMedicinalHerbs(
            service.resourceSnapshot(actor.locationId),
            actor.position,
            navigation,
            tileSize * 2,
            now
        )
        for (const node of candidates) {
            if (!service.workIsAllowed(actor, gather(node.id))) {
                continue
            }
            if (
                distance(actor.position, node.position) <=
                resourceInteractionRange
            ) {
                collect(actor, room, node.id, now)
                this.recordStop(actor)
                return
            }
            const path = gatheringPath(
                actor.position,
                node.position,
                navigation,
                tileSize * 2
            )
            const end = path?.at(-1)
            if (path !== undefined && end !== undefined) {
                actor.setPath(path)
                this.detour = {
                    nodeId: node.id,
                    locationId: actor.locationId,
                    deathSequence: actor.deathSequence,
                    path,
                    end,
                    expiresAt: now + workerDecisionMs * 6,
                }
                return
            }
        }
    }

    /** Runs with the ordinary worker controller after threat and incident handling. */
    public advance(actor: GameCharacter, room: GameRoom, now: number): boolean {
        const detour = this.detour
        if (detour === undefined) {
            return false
        }
        if (!currentDetour(detour, actor, now) || !canCarryHarvest(actor)) {
            this.cancel(actor)
            return false
        }
        const service = room.adventureForWorkers()
        if (!service.workIsAllowed(actor, gather(detour.nodeId))) {
            this.cancel(actor)
            return false
        }
        const check = service.inspectGather(
            actor,
            detour.nodeId,
            'harvest',
            now,
            room.navigationFor(actor)
        )
        if (check.status === 'ready') {
            this.cancel(actor)
            return collect(actor, room, detour.nodeId, now)
        }
        if (check.status === 'range' && actor.hasPath()) {
            return true
        }
        this.cancel(actor)
        return false
    }

    public cancel(actor: GameCharacter): void {
        if (this.detour === undefined) {
            return
        }
        if (actor.path === this.detour.path) {
            actor.clearPath()
        }
        this.detour = undefined
        this.recordStop(actor)
    }

    private recordStop(actor: GameCharacter): void {
        this.lastStop = {
            locationId: actor.locationId,
            position: { ...actor.position },
        }
    }
}

function canCarryHarvest(actor: GameCharacter): boolean {
    return (
        knowsHerbalism(actor) &&
        canAddInventoryItems(actor.inventory, [
            {
                instanceId: 'worker-herb-preview',
                itemId: HERB_ITEM_IDS.healing,
                quantity: maximumHerbYield(
                    'healing',
                    herbRank(actor, 'healing')
                ),
            },
        ])
    )
}

function currentDetour(
    detour: HerbDetour,
    actor: GameCharacter,
    now: number
): boolean {
    return (
        now < detour.expiresAt &&
        actor.locationId === detour.locationId &&
        actor.deathSequence === detour.deathSequence &&
        (actor.path === detour.path ||
            (!actor.hasPath() && distance(actor.position, detour.end) <= 1))
    )
}

function visibleMedicinalHerbs(
    resources: readonly AdventureResourceNode[],
    from: Vector2,
    navigation: NavigationService,
    detourBudget: number,
    now: number
): AdventureResourceNode[] {
    const buildings = navigation.grid.buildings ?? []
    return resources
        .filter(
            (node) =>
                node.herbKind === 'healing' &&
                canGatherNode(node, now) &&
                distance(from, node.position) <=
                    resourceInteractionRange + detourBudget &&
                visibleBuildingPoint(buildings, from, node.position) &&
                navigation.hasLineOfSight(from, node.position)
        )
        .sort((a, b) => {
            const byDistance =
                distance(from, a.position) - distance(from, b.position)
            return byDistance === 0 ? a.id.localeCompare(b.id) : byDistance
        })
}

function gatheringPath(
    from: Vector2,
    plant: Vector2,
    navigation: NavigationService,
    budget: number
): Vector2[] | undefined {
    const start = navigation.worldToTile(from)
    const nearbyTile = ({ x, y }: typeof start) =>
        Math.abs(x - start.x) <= 2 && Math.abs(y - start.y) <= 2
    let best: Vector2[] | undefined
    let bestLength = budget + 1e-6
    for (let y = -2; y <= 2; y += 1) {
        for (let x = -2; x <= 2; x += 1) {
            const tile = { x: start.x + x, y: start.y + y }
            const point = navigation.tileToWorld(tile)
            if (
                navigation.isSolidTile(tile) ||
                distance(from, point) > bestLength ||
                distance(point, plant) > resourceInteractionRange ||
                !navigation.hasLineOfSight(point, plant)
            ) {
                continue
            }
            const path = navigation.findPathWorld(
                from,
                point,
                false,
                nearbyTile
            )
            const length = path.reduce(
                (total, point, index) =>
                    total + distance(path[index - 1] ?? from, point),
                0
            )
            if (path.length > 0 && length < bestLength) {
                best = path
                bestLength = length
            }
        }
    }
    return best
}

function gather(nodeId: string) {
    return { type: 'gather', nodeId } as const
}

function collect(
    actor: GameCharacter,
    room: GameRoom,
    nodeId: string,
    now: number
): boolean {
    return executeWorkerAdventure(actor, room, gather(nodeId), now).accepted
}
