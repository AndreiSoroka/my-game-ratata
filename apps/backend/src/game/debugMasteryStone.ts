import {
    ARTISAN_STARS,
    authoredPhrase,
    type ConstellationId,
    formatMasteryExperience,
    type GameEventPayload,
    MASTERY_NAMES,
    masteryThreshold,
} from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import { constellationPathAvailable } from './constellationNodes'
import { openFatZombieBonusStar } from './fatZombieConstellation'
import { setAuthoredNotice, setNotice } from './notices'
import {
    awardDebugMasteryLevelOnly,
    awardMasteryExperience,
    canPractice,
} from './skillProgression'

export function useDebugMasteryStone(
    actor: GameCharacter,
    state: PlayerAdventure,
    id: ConstellationId,
    now: number
): GameEventPayload[] {
    if (
        !actor.connected ||
        actor.controllerKind !== 'network_player' ||
        actor.soul.controlSource !== 'human' ||
        !canPractice(actor)
    ) {
        return []
    }
    if (actor.archetype === 'fat_zombie') {
        if (id === 'fat_zombie') {
            setAuthoredNotice(
                state,
                openFatZombieBonusStar(actor)
                    ? 'world.debugFatZombieStarOpened'
                    : 'world.debugFatZombieComplete'
            )
        }
        return []
    }
    const mastery = actor.progression.masteries[id]
    const remaining = masteryThreshold(mastery.level) - mastery.experience
    if (remaining <= 0n) {
        return []
    }
    const events = constellationPathAvailable(id, actor.archetype)
        ? awardApplicableMastery(actor, id, remaining, now)
        : awardDebugMasteryLevelOnly(actor, id, remaining)
    if (events.length === 0) {
        return events
    }
    const { text, textMessage } = authoredPhrase(
        'world.debugMasteryAdvanced',
        {
            name: MASTERY_NAMES[id],
            experience: formatMasteryExperience(remaining),
            level: mastery.level,
        },
        { name: { key: `game.mastery.${id}` } }
    )
    setNotice(state, text, textMessage)
    return events.map((event) => ({ ...event, audienceIds: [actor.id] }))
}

function awardApplicableMastery(
    actor: GameCharacter,
    id: ConstellationId,
    experience: bigint,
    now: number
): GameEventPayload[] {
    if (id === 'artisan') {
        actor.progression.constellations.opened.add(ARTISAN_STARS.root)
        return awardMasteryExperience(actor, id, experience, {
            now,
            artisanBranch: 'wood',
        })
    }
    return awardMasteryExperience(actor, id, experience, { now })
}
