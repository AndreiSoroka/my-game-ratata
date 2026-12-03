import type { GameEventPayload } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { MovementLeg } from './movement'
import type { WorldLocations } from './worldLocations'
import type { LocationState } from './worldLocationState'

interface DungeonMovementContext {
    characters: ReadonlyMap<string, GameCharacter>
    now: number
    onEvents: (events: GameEventPayload[]) => void
    world: Pick<WorldLocations, 'fallThrough'>
}

interface FloorAction {
    order: number
    resolve: () => void
    fall?: true
}

/** Resolve only the source-floor contacts that precede death or successful travel. */
export function resolveDungeonFloorMovement(
    { collapses, spikes }: Pick<LocationState, 'collapses' | 'spikes'>,
    actor: GameCharacter,
    movement: readonly MovementLeg[],
    forced: boolean,
    context: DungeonMovementContext,
    passage?: FloorAction
): boolean {
    const { now, characters, onEvents } = context
    const actions: FloorAction[] = []
    for (const collapse of collapses ?? []) {
        const fall = collapse.movementContact(actor, movement)
        if (fall === undefined) {
            continue
        }
        actions.push({
            order: fall.order,
            fall: true,
            resolve: () =>
                onEvents(collapse.resolveContact(actor, fall, forced, context)),
        })
    }
    for (const plate of spikes ?? []) {
        const strike = plate.movementContact(actor, movement, now)
        if (strike === undefined) {
            continue
        }
        actions.push({
            order: strike.order,
            resolve: () => onEvents(plate.strike(actor, characters, now)),
        })
    }
    if (passage !== undefined) {
        actions.push(passage)
    }
    const { locationId } = actor
    for (const { resolve, fall } of actions.sort((a, b) => a.order - b.order)) {
        if (!actor.alive || actor.locationId !== locationId) {
            break
        }
        resolve()
        if (fall) {
            // A fall can redirect a spring slime to a ledge on this floor.
            // Subsequent contacts from the original sweep no longer apply.
            return true
        }
    }
    return false
}
