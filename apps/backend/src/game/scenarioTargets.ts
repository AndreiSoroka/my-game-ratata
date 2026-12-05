import type {
    AdventureResourceNode,
    FarmPlotSnapshot,
    ItemId,
    ScenarioSearchKind,
    Vector2,
    WorldChestSnapshot,
    WorldItemSnapshot,
} from '@my-game-ratata/contracts'
import { chestInteractionDistance } from '@my-game-ratata/contracts'

import { allowedMode, availableActor, visibleTarget } from './autoActionTargets'
import type { GameCharacter } from './character'
import { chestHasLineOfSight } from './chestInteraction'
import { canTargetByFaction } from './factions'
import { distance } from './math'
import type { GameRoom } from './room'

const sightRange = 240

export interface ScenarioTarget {
    id: string
    position: Vector2
    resource?: AdventureResourceNode
    chest?: WorldChestSnapshot
    item?: WorldItemSnapshot
    character?: GameCharacter
    farmId?: string
}

export function visibleScenarioEnemy(
    actor: GameCharacter,
    room: GameRoom,
    now: number,
    pinnedId?: string
): GameCharacter | undefined {
    if (pinnedId === undefined) {
        return room.findVisibleTarget(actor, sightRange, now)
    }
    const target = visibleScenarioCharacter(actor, room, now, pinnedId)
    return target?.alive === true && canTargetByFaction(actor, target, now)
        ? target
        : undefined
}

export function visibleScenarioCharacter(
    actor: GameCharacter,
    room: GameRoom,
    now: number,
    targetId: string
): GameCharacter | undefined {
    const target = room.getCharacter(targetId)
    return target !== actor &&
        target?.trainingTarget === undefined &&
        visibleTarget(actor, target, {
            navigation: room.navigationFor(actor),
            now,
        })
        ? target
        : undefined
}

export function findFriendlyScenarioTarget(
    actor: GameCharacter,
    room: GameRoom,
    now: number,
    distanceTiles?: number
): GameCharacter | undefined {
    const navigation = room.navigationFor(actor)
    const range =
        distanceTiles === undefined
            ? sightRange
            : Math.min(sightRange, distanceTiles * navigation.grid.tileWidth)
    return room
        .charactersFor(actor)
        .filter(
            (target) =>
                isScenarioFriendly(actor, target, now) &&
                distance(actor.position, target.position) <= range &&
                visibleTarget(actor, target, { navigation, now })
        )
        .sort(
            (first, second) =>
                distance(actor.position, first.position) -
                distance(actor.position, second.position)
        )[0]
}

export function isScenarioFriendly(
    actor: GameCharacter,
    target: GameCharacter,
    now: number
): boolean {
    return (
        target !== actor &&
        target.trainingTarget === undefined &&
        availableActor(target) &&
        allowedMode(actor, target, 'follow', now)
    )
}

export function visibleScenarioPlot(
    actor: GameCharacter,
    room: GameRoom,
    reference: { plotId: string; locationId: string },
    now: number
): FarmPlotSnapshot | undefined {
    if (reference.locationId !== actor.locationId) {
        return undefined
    }
    const plot = room
        .adventureForWorkers()
        .farmSnapshot(actor.locationId, now)
        .find((candidate) => candidate.id === reference.plotId)
    return plot !== undefined &&
        distance(actor.position, plot.position) <= sightRange &&
        room.navigationFor(actor).hasLineOfSight(actor.position, plot.position)
        ? plot
        : undefined
}

export function visibleScenarioTargets(
    actor: GameCharacter,
    room: GameRoom,
    kind: ScenarioSearchKind,
    itemId?: ItemId,
    now = Date.now(),
    pinnedResourceId?: string
): ScenarioTarget[] {
    if (kind === 'enemy') {
        const target = visibleScenarioEnemy(actor, room, now)
        return target === undefined
            ? []
            : [{ id: target.id, position: target.position, character: target }]
    }
    const navigation = room.navigationFor(actor)
    const targets = environmentalTargets(
        actor,
        room,
        kind,
        itemId,
        now,
        pinnedResourceId
    )
    const visible = (point: Vector2) =>
        distance(actor.position, point) <= 240 &&
        navigation.hasLineOfSight(actor.position, point)
    if (kind === 'chest' || kind === 'cart') {
        targets.push(
            ...room
                .scenarioEnvironment(actor)
                .chests.filter((chest) =>
                    kind === 'cart'
                        ? chest.kind === 'cart'
                        : chest.kind !== 'corpse' && chest.kind !== 'cart'
                )
                .map((chest) => ({
                    id: chest.id,
                    position: chest.position,
                    chest,
                }))
        )
    }
    if (kind === 'item') {
        targets.push(
            ...room
                .scenarioEnvironment(actor)
                .items.filter(
                    (item) => itemId === undefined || item.itemId === itemId
                )
                .map((item) => ({ id: item.id, position: item.position, item }))
        )
    }
    return targets
        .filter(
            (target) =>
                visible(target.position) ||
                resourceEdgeVisible(actor, target.resource, room) ||
                chestEdgeVisible(actor, target.chest, room)
        )
        .sort(
            (a, b) =>
                distance(actor.position, a.position) -
                distance(actor.position, b.position)
        )
}

function chestEdgeVisible(
    actor: GameCharacter,
    chest: WorldChestSnapshot | undefined,
    room: GameRoom
): boolean {
    return (
        chest !== undefined &&
        chestInteractionDistance(
            actor.position,
            chest.position,
            chest.bounds
        ) <= 240 &&
        chestHasLineOfSight(
            actor.position,
            chest.position,
            room.navigationFor(actor),
            240,
            chest.bounds
        )
    )
}
function environmentalTargets(
    actor: GameCharacter,
    room: GameRoom,
    kind: ScenarioSearchKind,
    itemId: ItemId | undefined,
    now: number,
    pinnedResourceId?: string
): ScenarioTarget[] {
    const material = kind === 'tree' ? 'wood' : kind
    const service = room.adventureForWorkers()
    const targets: ScenarioTarget[] = service
        .resourceSnapshot(actor.locationId, pinnedResourceId)
        .filter(
            (node) =>
                node.kind === material &&
                (material !== 'iron_ore' || node.source === 'stone') &&
                node.remaining > 0 &&
                (node.phase === undefined || node.phase === 'ready') &&
                (itemId === undefined || node.kind === itemId)
        )
        .map((resource) => ({
            id: resource.id,
            position: resource.position,
            resource,
        }))
    if (kind === 'grain') {
        targets.push(
            ...service
                .farmSnapshot(actor.locationId, now)
                .filter(
                    (plot) =>
                        plot.phase === 'ripe' &&
                        (pinnedResourceId === undefined ||
                            plot.id === pinnedResourceId)
                )
                .map((plot) => ({
                    id: plot.id,
                    position: plot.position,
                    farmId: plot.id,
                }))
        )
    }
    return targets
}
export function resourceEdgeVisible(
    actor: GameCharacter,
    node: AdventureResourceNode | undefined,
    room: GameRoom
): boolean {
    const bounds = node?.bounds
    if (bounds === undefined) {
        return false
    }
    const point = {
        x: Math.max(
            bounds.x - 1,
            Math.min(actor.position.x, bounds.x + bounds.width + 1)
        ),
        y: Math.max(
            bounds.y - 1,
            Math.min(actor.position.y, bounds.y + bounds.height + 1)
        ),
    }
    return (
        distance(actor.position, point) <= 240 &&
        room.navigationFor(actor).hasLineOfSight(actor.position, point)
    )
}
