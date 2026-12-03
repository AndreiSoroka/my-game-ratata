import type {
    DungeonRevealSnapshot,
    GameEventPayload,
} from '@my-game-ratata/contracts'

import type { DungeonSpikesDefinition } from '../../../../scripts/generate-dungeon-features.mjs'
import { resolveCharacterDamage } from './abilityDamage'
import type { GameCharacter } from './character'
import { resolveRespawnDelayMs } from './characterDamage'
import { available } from './crimeRules'
import { dungeonHazardContact } from './dungeonHazardContact'
import type { MovementLeg } from './movement'
import type { NavigationService } from './navigation'
import { isInsideTravelZone, type TravelZone } from './travelZone'

const cooldownMs = 30_000
export const dungeonSpikesGid = 2433

export class DungeonSpikes {
    private readonly zone: TravelZone
    private readonly struck = new Set<string>()
    private opened: DungeonRevealSnapshot | undefined
    private activatedAt = -Infinity
    private strikeDamage = 0

    public constructor(
        private readonly definition: DungeonSpikesDefinition,
        private readonly navigation: NavigationService
    ) {
        this.zone = {
            position: definition.position,
            triggerBounds: definition.bounds,
        }
    }

    public get reveal(): DungeonRevealSnapshot | undefined {
        return this.opened
    }

    public movementContact(
        actor: GameCharacter,
        movement: readonly MovementLeg[],
        now: number
    ) {
        if (!this.affects(actor) || this.struckThisTick(actor, now)) {
            return undefined
        }
        if (now !== this.activatedAt && now < this.activatedAt + cooldownMs) {
            return undefined
        }
        return dungeonHazardContact(
            this.navigation,
            this.zone,
            movement,
            actor.position
        )
    }

    public strike(
        entrant: GameCharacter,
        characters: ReadonlyMap<string, GameCharacter>,
        now: number
    ): GameEventPayload[] {
        if (!this.affects(entrant) || this.struckThisTick(entrant, now)) {
            return []
        }
        if (now === this.activatedAt) {
            return this.hit(entrant, now)
        }
        if (now < this.activatedAt + cooldownMs) {
            return []
        }

        const { id, index, locationId, position, surfaceGid } = this.definition
        this.strikeDamage = this.opened === undefined ? 50 : 40
        this.opened ??= {
            id,
            cells: [
                {
                    index,
                    floorGid: dungeonSpikesGid,
                    wallGid: 0,
                    surfaceGid,
                    solid: false,
                },
            ],
        }
        this.activatedAt = now
        this.struck.clear()
        const events: GameEventPayload[] = [
            {
                kind: 'dungeon_spikes',
                locationId,
                objectId: id,
                position,
                activatedAt: now,
            },
            ...this.hit(entrant, now),
        ]
        for (const occupant of characters.values()) {
            if (
                !this.struckThisTick(occupant, now) &&
                this.affects(occupant) &&
                isInsideTravelZone(occupant.position, this.zone)
            ) {
                events.push(...this.hit(occupant, now))
            }
        }
        return events
    }

    private struckThisTick(actor: GameCharacter, now: number): boolean {
        return now === this.activatedAt && this.struck.has(actor.id)
    }

    private affects(actor: GameCharacter): boolean {
        return (
            available(actor) &&
            actor.trainingTarget === undefined &&
            actor.locationId === this.definition.locationId
        )
    }

    private hit(actor: GameCharacter, now: number): GameEventPayload[] {
        this.struck.add(actor.id)
        return resolveCharacterDamage({
            actor,
            target: actor,
            amount: this.strikeDamage,
            damageKind: 'physical',
            now,
            respawnDelayMs: resolveRespawnDelayMs(actor),
        }).events
    }
}
