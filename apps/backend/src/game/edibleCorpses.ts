import {
    constellationIds,
    HOSTILE_TROPHY_ITEMS,
    type ItemId,
    masteryTotalExperience,
    type Vector2,
} from '@my-game-ratata/contracts'

import { ashSummoner } from './ashSkeletonState'
import type { GameCharacter } from './character'
import { canAwardDefeatTrophy } from './damageEvents'
import { createItemInstance } from './inventory'

export interface EdibleCorpse {
    id: string
    character: GameCharacter
    sequence: number
    position: Vector2
    experience: bigint
    kaplyaAlly: boolean
}

/** Availability follows the current death, including remains with no loot. */
export class EdibleCorpses {
    private readonly bodies = new Map<string, EdibleCorpse>()

    public constructor(
        private readonly locationId: string,
        private readonly hasRemains: (id: string) => boolean
    ) {}

    public remember(
        target: GameCharacter,
        id: string,
        kaplyaAlly: boolean,
        settled: boolean
    ): void {
        const existing = this.bodies.get(id)
        if (existing !== undefined) {
            existing.kaplyaAlly ||= kaplyaAlly
            return
        }
        if (
            target.trainingTarget !== undefined ||
            ashSummoner(target) !== undefined ||
            settled
        ) {
            return
        }
        let experience = 0n
        for (const id of constellationIds) {
            const mastery = target.progression.masteries[id]
            const total =
                masteryTotalExperience(mastery.level) + mastery.experience
            if (total > experience) {
                experience = total
            }
        }
        this.bodies.set(id, {
            id,
            character: target,
            sequence: target.deathSequence,
            position: { ...target.position },
            experience,
            kaplyaAlly,
        })
    }

    public get(id: string): EdibleCorpse | undefined {
        const corpse = this.bodies.get(id)
        if (corpse === undefined) {
            return undefined
        }
        const { character, sequence } = corpse
        if (
            character.alive ||
            character.deathSequence !== sequence ||
            character.locationId !== this.locationId ||
            (character.tags.has('state.retired') && !this.hasRemains(id))
        ) {
            this.bodies.delete(id)
            return undefined
        }
        return corpse
    }

    public list(): EdibleCorpse[] {
        return [...this.bodies.keys()].flatMap((id) => {
            const corpse = this.get(id)
            return corpse === undefined ? [] : [corpse]
        })
    }

    public forget(id: string): void {
        this.bodies.delete(id)
    }

    public prune(): void {
        for (const id of this.bodies.keys()) {
            this.get(id)
        }
    }
}

export function corpseId(target: GameCharacter): string {
    return `corpse:${target.id}:${String(target.deathSequence)}`
}

export function corpsePossessions(
    target: GameCharacter,
    returnTrophy?: ItemId
) {
    const contents = [...target.inventory, ...Object.values(target.equipment)]
    const trophyId =
        returnTrophy ??
        (canAwardDefeatTrophy(target) ? trophyFor(target) : undefined)
    const trophy =
        trophyId === undefined ? undefined : createItemInstance(trophyId)
    if (trophy !== undefined) {
        contents.push(trophy)
    }
    return { contents, trophy }
}

function trophyFor(target: GameCharacter) {
    return target.faction === 'monsters' &&
        ashSummoner(target) === undefined &&
        target.controllerKind !== 'network_player' &&
        target.soul.controlSource !== 'human'
        ? HOSTILE_TROPHY_ITEMS[target.archetype]
        : undefined
}
