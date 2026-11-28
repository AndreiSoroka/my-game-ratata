import { HERB_ITEM_IDS, type Vector2 } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { herbRank, maximumHerbYield } from './herbalism'
import { canAddInventoryItems } from './inventory'
import { distance } from './math'
import type { NavigationService } from './navigation'
import type { GameRoom } from './room'
import { canPerformSkillAction } from './skillProgression'

export function harvestHerbsWhileWalking(
    room: GameRoom,
    actor: GameCharacter,
    navigation: NavigationService,
    before: Vector2,
    now: number
): void {
    if (herbRank(actor, 'common') < 4 || !canPerformSkillAction(actor, now)) {
        return
    }
    const adventure = room.adventureForWorkers()
    if (
        adventure.workAvailableAt(actor) > now ||
        !canAddInventoryItems(actor.inventory, [
            {
                instanceId: 'harvest-preview',
                itemId: HERB_ITEM_IDS.common,
                quantity: maximumHerbYield('common', 4),
            },
        ])
    ) {
        return
    }

    const reach = Math.min(
        navigation.grid.tileWidth,
        navigation.grid.tileHeight
    )
    const node = adventure.selectResourceSnapshot(
        (candidate) => {
            if (
                candidate.herbKind !== 'common' ||
                candidate.locationId !== actor.locationId ||
                candidate.remaining <= 0
            ) {
                return Infinity
            }
            const point = nearestMovementPoint(
                before,
                actor.position,
                candidate.position
            )
            const separation = distance(point, candidate.position)
            return separation <= reach &&
                navigation.hasLineOfSight(actor.position, candidate.position)
                ? separation
                : Infinity
        },
        (left, right) => left.id.localeCompare(right.id)
    )
    if (node !== undefined) {
        const { events } = room.requestAdventure(
            actor,
            { type: 'gather', nodeId: node.id },
            now
        )
        if (events.length > 0) {
            room.publishEvents(events)
        }
    }
}

function nearestMovementPoint(
    from: Vector2,
    to: Vector2,
    point: Vector2
): Vector2 {
    const dx = to.x - from.x
    const dy = to.y - from.y
    const squaredDistance = dx * dx + dy * dy
    if (squaredDistance === 0) {
        return to
    }
    const progress =
        ((point.x - from.x) * dx + (point.y - from.y) * dy) / squaredDistance
    const along = Math.max(0, Math.min(1, progress))
    return { x: from.x + along * dx, y: from.y + along * dy }
}
