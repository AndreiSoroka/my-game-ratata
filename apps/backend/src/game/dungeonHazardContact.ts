import type { Vector2 } from '@my-game-ratata/contracts'

import type { MovementLeg } from './movement'
import type { NavigationService } from './navigation'
import {
    isInsideTravelZone,
    type TravelZone,
    travelZoneEntryFraction,
} from './travelZone'

/** Movement legs are ordered; a final tile occupancy follows every swept entry. */
export interface DungeonHazardContact {
    order: number
    swept: boolean
}

export function dungeonHazardContact(
    navigation: NavigationService,
    zone: TravelZone,
    movement: readonly MovementLeg[],
    position: Vector2
): DungeonHazardContact | undefined {
    for (const [index, { from, to }] of movement.entries()) {
        const entry = travelZoneEntryFraction(from, to, zone)
        if (entry === undefined) {
            continue
        }
        const fraction = Math.min(1, entry + 1e-6)
        if (
            navigation.hasLineOfSight(from, {
                x: from.x + (to.x - from.x) * fraction,
                y: from.y + (to.y - from.y) * fraction,
            })
        ) {
            return { order: index + entry, swept: true }
        }
    }
    return isInsideTravelZone(position, zone)
        ? { order: movement.length, swept: false }
        : undefined
}
