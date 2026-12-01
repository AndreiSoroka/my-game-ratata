import {
    authoredPhrase,
    type GameEventPayload,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import { resetMartyrStreak } from './martyr'
import { setNotice } from './notices'
import { tryPondPoison } from './pondPoison'
import { restoreEnergy } from './resourcePractice'
import { parkCart } from './worldCart'
import type { WorldObjectDefinition } from './worldObjectData'
import { withWorldSound } from './worldSound'

export function drinkWater(
    actor: GameCharacter,
    state: PlayerAdventure,
    object: WorldObjectDefinition,
    now: number,
    random: () => number
): GameEventPayload[] {
    parkCart(actor)
    const { restored, events } = restoreEnergy(actor, 15, now)
    if (restored > 0) {
        resetMartyrStreak(actor)
    }
    const recovered = authoredPhrase(
        restored > 0 ? 'world.drinkRestore' : 'world.drinkFull'
    )
    if (
        object.interactionAreas !== undefined &&
        tryPondPoison(actor, object.pondLife === true, now, random)
    ) {
        const poison = authoredPhrase('world.drinkPoison')
        setNotice(state, `${recovered.text} ${poison.text}`, {
            ...recovered.textMessage,
            following: [poison.textMessage],
        })
    } else {
        setNotice(state, recovered.text, recovered.textMessage)
    }
    return [
        ...events,
        withWorldSound(
            { kind: 'water_drink', actorId: actor.id, ...recovered },
            'drink',
            actor.locationId,
            actor.position,
            { sourceActorId: actor.id }
        ),
    ]
}
