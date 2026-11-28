import {
    type AbilityId,
    type CharacterControlSnapshot,
    type CharacterRelationship,
    type CharacterSnapshot,
    type ClientMessage,
    containerBounds,
    graveBounds,
    isArrowAbility,
    isFireSpell,
    MAGIC_ABILITY_RULES,
    MOVEMENT_RULES,
    type Vector2,
    type WorldGraveSnapshot,
    type WorldObjectBounds,
    type WorldObjectSnapshot,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'

import { graveName } from '@/entities/graves'
import { itemStackLabel } from '@/entities/items'
import { abilityUsage } from '@/entities/progression'
import { characterName, itemName, locationName, tGame, tLocalized } from '@/shared/lib/i18n'

import { herbItemForNode } from '../assets/herbAppearance'
import { relation } from './combatTargeting'
import { targetInteractionDistance } from './interactionTargets'

export type WorldSelectionTargetKind =
    'character' | 'world' | 'resource' | 'farm' | 'chest' | 'item' | 'grave' | 'portal'

export interface WorldSelectionTarget {
    key: string
    id: string
    kind: WorldSelectionTargetKind
    name: string
    position: Vector2
    bounds?: WorldObjectBounds
    interactionAreas?: WorldObjectBounds[]
    door?: WorldObjectSnapshot['door']
    relationship?: CharacterRelationship
}

export type WorldTargetVisibility = (target: WorldSelectionTarget) => boolean

export interface WorldSelectionOptions {
    tileSize: number
    isVisible: WorldTargetVisibility
    characters?: readonly CharacterSnapshot[]
}

export function activeGatherAction(control: CharacterControlSnapshot | undefined) {
    const action = control?.action
    return control?.mode === 'action' && action?.kind === 'gather' ? action : undefined
}

export function matchesGatherCommand(
    work: ReturnType<typeof activeGatherAction>,
    command: ClientMessage
): boolean {
    const requested = command.type === 'auto_action' ? command.action : undefined
    return (
        work !== undefined &&
        requested?.kind === 'gather' &&
        work.nodeId === requested.nodeId &&
        (work.operation ?? 'harvest') === (requested.operation ?? 'harvest')
    )
}

/** Selection allows room to approach with every learned ability, independently of action reach. */
export function worldSelectionRange(player: CharacterSnapshot, tileSize: number): number {
    return Math.max(
        tileSize * 12,
        ...(player.abilities?.known ?? []).map(
            (ability) => abilitySelectionRange(player, ability, tileSize) + tileSize * 3
        )
    )
}

function abilitySelectionRange(player: CharacterSnapshot, ability: AbilityId, tileSize: number) {
    if (isFireSpell(ability)) return MAGIC_ABILITY_RULES[ability].rangeTiles * tileSize
    const range = abilityUsage(player, ability).range
    if (isArrowAbility(ability) && player.abilities?.parameters?.[ability] === undefined)
        return (range / MOVEMENT_RULES.stepDistance) * tileSize
    return range
}

/** Functional targets from the observer's snapshot; no range-dependent action lists are needed. */
export function worldTargetCandidates(
    snapshot: WorldSnapshot,
    player: CharacterSnapshot,
    characters: readonly CharacterSnapshot[] = snapshot.characters
): WorldSelectionTarget[] {
    const onLocation = (locationId: string) =>
        !snapshot.location || locationId === snapshot.location.id
    const graves = (snapshot.graves ?? []).filter(
        (grave) => grave.phase !== 'purified' && onLocation(grave.locationId)
    )
    return [
        ...characterCandidates(characters, player),
        ...portalTargets(snapshot, onLocation),
        ...graves.map((grave): WorldSelectionTarget => ({
            key: `grave:${grave.id}`,
            id: grave.id,
            kind: 'grave',
            name: graveName(grave),
            position: grave.position,
            bounds: graveBounds(grave.position),
        })),
        ...(snapshot.adventure?.worldObjects ?? [])
            // Authored barrels have a container identity, not a second world-object target.
            .filter((object) => object.kind !== 'barrel')
            .map((object): WorldSelectionTarget => ({
                key: `world:${object.id}`,
                id: object.id,
                kind: 'world',
                name: tLocalized(object.nameMessage, object.name),
                position: object.position,
                bounds: object.bounds,
                interactionAreas: object.interactionAreas,
                door: object.door,
            })),
        ...(snapshot.adventure?.resourceNodes ?? [])
            .filter(
                (node) =>
                    onLocation(node.locationId) &&
                    node.phase !== 'removed' &&
                    node.phase !== 'depleted' &&
                    (node.remaining > 0 || node.phase === 'growing' || node.phase === 'stump')
            )
            .map((node): WorldSelectionTarget => ({
                key: `resource:${node.id}`,
                id: node.id,
                kind: 'resource',
                name:
                    node.phase === 'stump'
                        ? tGame('game.world.stump')
                        : node.phase === 'growing'
                          ? tGame('game.world.saplingWorldTargetSelection')
                          : itemName(node.kind === 'herbs' ? herbItemForNode(node) : node.kind),
                position: node.position,
                bounds: node.bounds,
            })),
        ...(snapshot.adventure?.farmPlots ?? [])
            .filter((plot) => onLocation(plot.locationId))
            .map((plot): WorldSelectionTarget => ({
                key: `farm:${plot.id}`,
                id: plot.id,
                kind: 'farm',
                name: plot.name,
                position: plot.position,
            })),
        ...containerCandidates(snapshot, graves),
        ...snapshot.items.map((item): WorldSelectionTarget => ({
            key: `item:${item.id}`,
            id: item.id,
            kind: 'item',
            name: itemStackLabel(item),
            position: item.position,
        })),
    ]
}

function portalTargets(
    snapshot: WorldSnapshot,
    onLocation: (locationId: string) => boolean
): WorldSelectionTarget[] {
    return (snapshot.portals ?? [])
        .filter((portal) => portal.expiresAt > snapshot.serverTime && onLocation(portal.locationId))
        .map((portal) => ({
            key: `portal:${portal.id}`,
            id: portal.id,
            kind: 'portal',
            name: tGame('game.world.portalDestination', {
                destination: locationName(portal.destinationLocationId, portal.destinationName),
            }),
            position: portal.position,
        }))
}

function characterCandidates(
    characters: readonly CharacterSnapshot[],
    player: CharacterSnapshot
): WorldSelectionTarget[] {
    return characters
        .filter(
            (character) =>
                character.id !== player.id &&
                !character.tags.includes('offline') &&
                (character.alive ||
                    (relation(character, player) !== 'hostile' &&
                        !character.life?.retired &&
                        (character.life?.reviveMsLeft ?? 0) > 0))
        )
        .map((character) => ({
            key: `character:${character.id}`,
            id: character.id,
            kind: 'character',
            name: characterName(character.id, character.nickname),
            position: character.position,
            relationship: relation(character, player),
        }))
}

function containerCandidates(
    snapshot: WorldSnapshot,
    graves: readonly WorldGraveSnapshot[]
): WorldSelectionTarget[] {
    return snapshot.chests
        .filter(
            (chest) =>
                chest.kind !== 'corpse' ||
                !graves.some(
                    (grave) =>
                        grave.position.x === chest.position.x &&
                        grave.position.y === chest.position.y
                )
        )
        .map((chest) => ({
            key: `chest:${chest.id}`,
            id: chest.id,
            kind: 'chest',
            name:
                chest.kind === 'cart'
                    ? tGame('game.world.cart')
                    : (chest.title ??
                      (chest.kind === 'corpse'
                          ? tGame('game.world.body')
                          : chest.kind === 'barrel'
                            ? tGame('game.world.barrel')
                            : tGame('game.world.chest'))),
            position: chest.position,
            bounds: chest.bounds ?? containerBounds(chest.position),
        }))
}

export function isWorldTargetEligible(
    target: WorldSelectionTarget,
    player: CharacterSnapshot,
    range: number,
    isVisible: WorldTargetVisibility
): boolean {
    return (
        player.alive &&
        !player.tags.includes('offline') &&
        targetInteractionDistance(player.position, target) <= range &&
        isVisible(target)
    )
}

export function selectableWorldTargets(
    snapshot: WorldSnapshot,
    player: CharacterSnapshot,
    options: WorldSelectionOptions
): WorldSelectionTarget[] {
    const range = worldSelectionRange(player, options.tileSize)
    return worldTargetCandidates(snapshot, player, options.characters)
        .filter((target) => isWorldTargetEligible(target, player, range, options.isVisible))
        .sort(
            (first, second) =>
                targetInteractionDistance(player.position, first) -
                    targetInteractionDistance(player.position, second) ||
                first.key.localeCompare(second.key)
        )
}

/** Move one step through the caller's ordered list of eligible targets. */
export function nextWorldTarget(
    targets: readonly Pick<WorldSelectionTarget, 'key'>[],
    currentKey: string | undefined,
    reverse = false
): string | undefined {
    if (!targets.length) return undefined
    const current = targets.findIndex((target) => target.key === currentKey)
    const next =
        current < 0
            ? reverse
                ? targets.length - 1
                : 0
            : (current + (reverse ? -1 : 1) + targets.length) % targets.length
    return targets[next]?.key
}
