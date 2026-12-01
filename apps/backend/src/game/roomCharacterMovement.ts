import type { GameCharacter } from './character'
import { recordMovementNoise } from './hearing'
import { harvestHerbsWhileWalking } from './herbAutoHarvest'
import { idleSideStep } from './idleNpcSpacing'
import {
    advanceCharacter,
    type MovementContext,
    type MovementLeg,
} from './movement'
import type { SimulationContext } from './roomSimulation'
import {
    characterMovementIntent,
    sendTravelNotice,
    stairMovementSteps,
    travelRoomCharacter,
} from './roomTravel'
import { advanceCharacterPoison } from './slimePoison'
import { practiceStealthMovement } from './stealthPractice'

export function advanceWorldCharacter(
    character: GameCharacter,
    context: SimulationContext,
    yielding: ReadonlySet<string>,
    onEnergyRegen?: Parameters<typeof advanceCharacter>[0]['onEnergyRegen'],
    onMotionResolved?: Parameters<
        typeof advanceCharacter
    >[0]['onMotionResolved']
): void {
    const { now, deltaMs, world, onEvents } = context
    const poison = advanceCharacterPoison(character, now, deltaMs)
    if (poison.length > 0) {
        onEvents(poison)
    }
    const intent = characterMovementIntent(character, now, deltaMs)
    const before = { ...character.position }
    const { collapse, navigation } = world.get(character.locationId)
    const travelSteps = stairMovementSteps(navigation)
    const fallSteps: MovementLeg[] = []
    let involuntary = false
    const idleDestination = yielding.has(character.id)
        ? idleSideStep(
              character,
              context.room.charactersFor(character),
              yielding,
              navigation,
              now
          )
        : undefined
    advanceMovement(context, {
        character,
        deltaMs,
        now,
        ...(idleDestination === undefined ? {} : { idleDestination }),
        ...(onMotionResolved === undefined ? {} : { onMotionResolved }),
        travelSteps,
        onFallMovement:
            collapse === undefined
                ? undefined
                : (leg, forced) => {
                      fallSteps.push(leg)
                      involuntary ||= forced
                  },
        navigation,
        ...(onEnergyRegen === undefined ? {} : { onEnergyRegen }),
    })
    onEvents(
        practiceStealthMovement(
            character,
            before,
            context.characters.values(),
            navigation,
            now
        )
    )
    if (collapse !== undefined) {
        const fall = collapse.resolveMovement(
            character,
            fallSteps,
            involuntary,
            context
        )
        if (fall !== undefined) {
            onEvents(fall)
            return
        }
    }
    const notice = travelRoomCharacter(
        character,
        intent,
        world,
        context.characters,
        now,
        travelSteps ?? before
    )
    if (notice !== undefined) {
        sendTravelNotice(character, notice, context)
    }
}

function advanceMovement(
    { room, characters, onEvents }: SimulationContext,
    movement: MovementContext
): void {
    const { character, navigation, now } = movement
    const event = advanceCharacter({
        ...movement,
        onEvents,
        onOrdinaryWalk: (origin) =>
            harvestHerbsWhileWalking(room, character, navigation, origin, now),
        onNoise: (noise) =>
            recordMovementNoise(room, noise, characters.values()),
    })
    if (event !== undefined) {
        onEvents([event])
    }
}
