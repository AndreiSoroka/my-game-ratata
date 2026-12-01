import type {
    AttackGeometry,
    DungeonRevealSnapshot,
    GameEventPayload,
    Vector2,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { PendingAttackHit } from './characterState'
import type { AttackContext } from './combat'
import { attackDelivery } from './combatDefense'
import { isInAttackGeometry } from './combatGeometry'
import { available } from './crimeRules'
import type { DungeonCollapseDefinition } from './dungeonCollapseData'
import {
    type DungeonHazardContact,
    dungeonHazardContact,
} from './dungeonHazardContact'
import { withinDungeonDraftRange } from './dungeonSecrets'
import { resolvedWeaponWear } from './itemDurability'
import { facingDirection } from './math'
import type { MovementLeg } from './movement'
import type { NavigationService } from './navigation'
import { isOpenDungeonHole } from './pathfinding'
import { invalidateManualStop } from './stopCorrection'
import { isInsideTravelZone, type TravelZone } from './travelZone'
import type { WorldLocations } from './worldLocations'
import { withWorldSound } from './worldSound'

interface DungeonFallContext {
    characters: ReadonlyMap<string, GameCharacter>
    now: number
    world: Pick<WorldLocations, 'fallThrough'>
}

export function tryFragileFloorHit(
    { actor, hitFragileFloor, now }: AttackContext,
    attack: PendingAttackHit,
    geometry: AttackGeometry
): GameEventPayload[] | undefined {
    if (
        hitFragileFloor === undefined ||
        attack.origin !== 'basic' ||
        attack.abilityId !== undefined ||
        attack.targetId !== undefined ||
        attack.target !== undefined ||
        attackDelivery(attack) !== 'melee_physical' ||
        attack.damageMultiplier <= 0
    ) {
        return undefined
    }
    const collapse = hitFragileFloor(geometry)
    return collapse === undefined
        ? undefined
        : [...collapse, ...resolvedWeaponWear(actor, attack, 1, now)]
}

/** A floor cell with a private threshold and a permanent reveal when it gives way. */
export class DungeonCollapse {
    private readonly zone: TravelZone
    private readonly tile: Vector2
    private opened: DungeonRevealSnapshot | undefined

    public constructor(
        public readonly definition: DungeonCollapseDefinition,
        private readonly navigation: NavigationService
    ) {
        const { position } = definition
        const { tileWidth, tileHeight } = navigation.grid
        this.tile = navigation.worldToTile(position)
        this.zone = {
            position,
            triggerBounds: {
                x: this.tile.x * tileWidth,
                y: this.tile.y * tileHeight,
                width: tileWidth,
                height: tileHeight,
            },
        }
    }

    public draftAt(position: Vector2): boolean {
        const source = this.definition.position
        return (
            withinDungeonDraftRange(position, source, this.navigation.grid) &&
            this.navigation.hasLineOfSight(position, source)
        )
    }

    public rubbleAt(position: Vector2): boolean {
        const source = this.definition.position
        const { tileWidth, tileHeight } = this.navigation.grid
        return (
            Math.hypot(
                (position.x - source.x) / tileWidth,
                (position.y - source.y) / tileHeight
            ) <= 3 && this.navigation.hasLineOfSight(position, source)
        )
    }

    public get reveal(): DungeonRevealSnapshot | undefined {
        return this.opened
    }

    public resolveMovement(
        actor: GameCharacter,
        movement: readonly MovementLeg[],
        forced: boolean,
        context: DungeonFallContext
    ): GameEventPayload[] | undefined {
        const contact = this.movementContact(actor, movement)
        return contact === undefined
            ? undefined
            : this.resolveContact(actor, contact, forced, context)
    }

    public movementContact(
        actor: GameCharacter,
        movement: readonly MovementLeg[]
    ) {
        return this.affects(actor) &&
            (this.opened !== undefined ||
                actor.config.weightKg >= this.definition.minimumWeightKg)
            ? dungeonHazardContact(
                  this.navigation,
                  this.zone,
                  movement,
                  actor.position
              )
            : undefined
    }

    public resolveContact(
        actor: GameCharacter,
        contact: DungeonHazardContact,
        forced: boolean,
        context: DungeonFallContext
    ): GameEventPayload[] {
        if (this.opened === undefined) {
            return this.open(context, actor)
        }
        const events = context.world.fallThrough(
            actor,
            this.definition,
            forced || !contact.swept ? 30 : 20,
            context.now
        )
        return [...events, this.fallSound()]
    }

    public strike(
        actor: GameCharacter,
        geometry: AttackGeometry,
        context: DungeonFallContext
    ): GameEventPayload[] | undefined {
        return this.opened === undefined && this.canHit(actor, geometry)
            ? this.open(context)
            : undefined
    }

    private affects(actor: GameCharacter): boolean {
        return (
            available(actor) &&
            actor.trainingTarget === undefined &&
            actor.locationId === this.definition.locationId
        )
    }

    private canHit(actor: GameCharacter, geometry: AttackGeometry): boolean {
        const { x, y } = this.navigation.worldToTile(actor.position)
        const facing = facingDirection(actor.facing)
        if (x + facing.x !== this.tile.x || y + facing.y !== this.tile.y) {
            return false
        }

        const { position } = this.definition
        const { tileWidth, tileHeight } = this.navigation.grid
        const face = {
            x:
                facing.x === 0
                    ? actor.position.x
                    : position.x - facing.x * (tileWidth / 2 - 1e-5),
            y:
                facing.y === 0
                    ? actor.position.y
                    : position.y - facing.y * (tileHeight / 2 - 1e-5),
        }
        return (
            isInAttackGeometry(face, geometry) &&
            this.navigation.hasLineOfSight(actor.position, face)
        )
    }

    private open(
        { world, characters, now }: DungeonFallContext,
        entrant?: GameCharacter
    ): GameEventPayload[] {
        const { id, cell, holeGid, surfaceGid } = this.definition
        this.opened = {
            id,
            cells: [
                {
                    index: cell,
                    floorGid: holeGid,
                    wallGid: 0,
                    surfaceGid,
                    solid: false,
                },
            ],
        }
        this.navigation.grid.openDungeonHole = cell
        const events: GameEventPayload[] = []
        if (entrant !== undefined) {
            events.push(...world.fallThrough(entrant, this.definition, 30, now))
        }
        for (const occupant of characters.values()) {
            if (this.affects(occupant)) {
                events.push(...this.reactToOpening(occupant, world, now))
            }
        }
        const { locationId, position } = this.definition
        events.push(
            withWorldSound(
                { kind: 'dungeon_collapse', locationId },
                'dungeonCollapse',
                locationId,
                position
            )
        )
        return events
    }

    private fallSound(): GameEventPayload {
        const { locationId, position } = this.definition
        return withWorldSound(
            { kind: 'dungeon_fall', locationId },
            'dungeonFall',
            locationId,
            position
        )
    }

    private reactToOpening(
        occupant: GameCharacter,
        world: DungeonFallContext['world'],
        now: number
    ): GameEventPayload[] {
        if (isInsideTravelZone(occupant.position, this.zone)) {
            return world.fallThrough(occupant, this.definition, 30, now)
        }
        invalidateManualStop(occupant)
        const { grid } = this.navigation
        if (
            occupant
                .remainingPath()
                .slice(0, -1)
                .some((point) =>
                    isOpenDungeonHole(grid, this.navigation.worldToTile(point))
                )
        ) {
            occupant.clearPath()
        }
        return []
    }
}
