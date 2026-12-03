import type { GameCharacter } from './character'
import { fullConstellationCatalog } from './constellationNodes'
import { constellationRandom } from './constellationRandom'
import {
    canDiscoverConstellationStar,
    minimumConstellationLevel,
} from './constellationRequirements'
import {
    activeConstellationStars,
    reconcileConstellationLevels,
} from './constellations'
import { effectiveMaxEnergy, effectiveMaxMana } from './effectiveResources'
import { openFatZombieBonusStar } from './fatZombieConstellation'
import type { NavigationService } from './navigation'
import { captureMasteryLevels } from './skillProgression'
import type { SpawnedCharacter } from './spawns'

const skeletonStars = fullConstellationCatalog.filter(
    ({ constellationId }) =>
        constellationId === 'blade' || constellationId === 'undead'
)

/** Spend one point per legal starting star and return the unspent floor budget. */
export function grantDungeonEnemyStartingStars(
    enemies: readonly SpawnedCharacter[],
    navigation: NavigationService,
    points: number,
    worldSeed: string
): number {
    if (points === 0) {
        return 0
    }

    const { id, width } = navigation.grid
    let candidates = enemies
        .filter(
            ({ character: { archetype } }) =>
                archetype === 'skeleton' || archetype === 'fat_zombie'
        )
        .map(({ character }) => {
            const { x, y } = navigation.worldToTile(character.spawnPosition)
            const cell = y * width + x
            const seed = `${worldSeed}:${id}:${String(cell)}:${character.archetype}:dungeon-bonus`
            return {
                character,
                cell,
                rank: constellationRandom(`${seed}:priority`)(),
                random: constellationRandom(`${seed}:stars`),
            }
        })
        .sort((a, b) => {
            if (a.rank !== b.rank) {
                return a.rank - b.rank
            }
            if (a.cell !== b.cell) {
                return a.cell - b.cell
            }
            return a.character.archetype.localeCompare(b.character.archetype)
        })

    const enhanced = new Set<GameCharacter>()
    let remaining = points
    while (remaining > 0 && candidates.length > 0) {
        const nextRound: typeof candidates = []
        for (const candidate of candidates) {
            if (remaining === 0) {
                break
            }
            const { character, random } = candidate
            if (openNextStartingStar(character, random)) {
                remaining -= 1
                enhanced.add(character)
                reconcileConstellationLevels(character)
                nextRound.push(candidate)
            }
        }
        candidates = nextRound
    }
    for (const actor of enhanced) {
        actor.hp = actor.maxHp
        actor.energy = effectiveMaxEnergy(actor)
        actor.mana = effectiveMaxMana(actor)
    }
    return remaining
}

function openNextStartingStar(
    actor: GameCharacter,
    random: () => number
): boolean {
    if (actor.archetype === 'fat_zombie') {
        return openFatZombieBonusStar(actor, random)
    }

    const { opened } = actor.progression.constellations
    const active = activeConstellationStars(actor)
    const levels = captureMasteryLevels(actor)
    const frontier = skeletonStars.filter((star) => {
        const path = star.constellationId
        return (
            !opened.has(star.id) &&
            canDiscoverConstellationStar(star, {
                opened: active,
                levels: {
                    ...levels,
                    [path]: Math.max(
                        levels[path],
                        minimumConstellationLevel(star.id)
                    ),
                },
                knownAbilities: actor.abilities.known,
            })
        )
    })
    const selected = frontier[Math.floor(random() * frontier.length)]
    if (selected === undefined) {
        return false
    }

    const mastery = actor.progression.masteries[selected.constellationId]
    mastery.level = Math.max(
        mastery.level,
        minimumConstellationLevel(selected.id)
    )
    opened.add(selected.id)
    return true
}
