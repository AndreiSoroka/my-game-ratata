import type { CompanionWorld } from './agentDecisions'
import type { GameCharacter } from './character'
import { supportPrayerDecision } from './clericPolicy'
import type { CharacterController } from './controllers'
import type { GameRoom } from './room'

export class ClericController implements CharacterController {
    public update(character: GameCharacter, room: GameRoom, now: number): void {
        const world: CompanionWorld = room
        if (
            world.requestAbility === undefined ||
            character.controllerKind === 'network_player' ||
            character.soul.controlSource !== 'script'
        ) {
            return
        }
        const context = world.abilityContextFor?.(character, now) ?? {
            characters: world.charactersFor?.(character) ?? [],
            navigation: world.navigationFor(character),
            now,
        }
        room.publishEvents(
            supportPrayerDecision(
                character,
                context,
                world.requestAbility.bind(world)
            )
        )
    }
}
