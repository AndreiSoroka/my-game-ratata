import type { WorldObjectBounds } from './environment'
import { HERB_ITEM_IDS } from './herbs'
import type {
    CharacterFacing,
    CharacterVisualId,
    ItemId,
    ItemInstanceSnapshot,
    Vector2,
} from './index'
import { clothingItemIds } from './inventory'
import type { LocalizedMessage } from './locales'
import { PORTABLE_LIGHT_RADIUS } from './portableLights'

export const storageCapacities = {
    jar: 4,
    tub: 8,
    dresser: 12,
    barrel: 16,
    crate: 20,
} as const
export type StorageKind = keyof typeof storageCapacities
export type ContainerKind = 'chest' | StorageKind | 'corpse' | 'cart'

const storageKinds = new Set<string>(Object.keys(storageCapacities))
export function isStorageKind(kind: unknown): kind is StorageKind {
    return typeof kind === 'string' && storageKinds.has(kind)
}

const jarSupplies = [
    'grain',
    'wheat_seed',
    'unknown_herb',
    ...Object.values(HERB_ITEM_IDS),
]
const tubSupplies = [...jarSupplies, 'food', 'fiber', 'sapling']
const restrictedContainerItems: Partial<
    Record<ContainerKind, ReadonlySet<string>>
> = {
    jar: new Set(jarSupplies),
    tub: new Set(tubSupplies),
    dresser: new Set([
        ...clothingItemIds,
        'fiber',
        ...Object.keys(PORTABLE_LIGHT_RADIUS),
    ]),
    barrel: new Set([...tubSupplies, 'wood', 'brushwood']),
    corpse: new Set(),
}

export function containerAcceptsItem(
    kind: ContainerKind | undefined,
    itemId: ItemId
): boolean {
    return (
        kind === undefined ||
        (restrictedContainerItems[kind]?.has(itemId) ?? true)
    )
}
export const containerLabels = {
    savvaChest: ['Сундук Саввы', 'Savva’s chest'],
    bones: ['Старые кости', 'Old bones'],
    remains: ['Останки', 'Remains'],
    bodyOf: ['Тело: {name}', 'Body: {name}'],
} as const

export type ContainerLabel =
    | { kind: Exclude<keyof typeof containerLabels, 'bodyOf'> }
    | { kind: 'bodyOf'; characterId: string; nickname: string }

export function legacyContainerTitle(label: ContainerLabel): string {
    const russian = containerLabels[label.kind][0]
    return label.kind === 'bodyOf'
        ? russian.replace('{name}', () => label.nickname)
        : russian
}

export interface ContainerContentsDefinition {
    itemId: ItemId
    quantity: number
}
export interface AuthoredContainerDefinition {
    id: string
    kind: StorageKind
    title: string
    titleMessage?: LocalizedMessage
    propId: string
    bounds: WorldObjectBounds
    contents: ContainerContentsDefinition[]
}

export const CHEST_INTERACTION_RANGE = 28
export const CHEST_FOOTPRINT_SIZE = 16
export const CHEST_CAPACITY = 25

export interface OpenChestClientMessage {
    type: 'open_chest'
    chestId: string
}

export type ChestClientMessage =
    | OpenChestClientMessage
    | { type: 'take_chest_item'; chestId: string; itemInstanceId: string }
    | {
          type: 'put_chest_item'
          chestId: string
          itemInstanceId: string
          quantity?: number
      }
    | { type: 'take_all_chest_items'; chestId: string }
    | { type: 'close_chest'; chestId: string }
    | { type: 'take_chest_gold'; chestId: string }

export interface CorpseAppearance {
    characterId: string
    visualId: CharacterVisualId
    facing: CharacterFacing
}

export type WorldChestState = 'closed' | 'open'

export interface WorldChestSnapshot {
    kind?: ContainerKind
    facing?: CharacterFacing
    carrierId?: string
    title?: string
    label?: ContainerLabel
    titleMessage?: LocalizedMessage
    propId?: string
    bounds?: WorldObjectBounds
    corpse?: CorpseAppearance
    /** Finalized remains available for a shared Ash ritual. */
    raisable?: true
    /** The corpse has only ritual remains. Ordinary loot has already been taken. */
    ashOnly?: true
    id: string
    itemCount: number
    position: Vector2
    state: WorldChestState
}

export interface ChestContainerSnapshot {
    kind?: ContainerKind
    title?: string
    label?: ContainerLabel
    titleMessage?: LocalizedMessage
    gold?: number
    capacity?: number
    chestId: string
    items: ItemInstanceSnapshot[]
}

/** Distance to the physical chest footprint, not its tall visual sprite. */
export function chestInteractionDistance(
    actor: Vector2,
    chest: Vector2,
    bounds = containerBounds(chest)
): number {
    return Math.hypot(
        Math.max(0, bounds.x - actor.x, actor.x - bounds.x - bounds.width),
        Math.max(0, bounds.y - actor.y, actor.y - bounds.y - bounds.height)
    )
}

export function containerBounds(position: Vector2): WorldObjectBounds {
    const half = CHEST_FOOTPRINT_SIZE / 2
    return {
        x: position.x - half,
        y: position.y - half,
        width: CHEST_FOOTPRINT_SIZE,
        height: CHEST_FOOTPRINT_SIZE,
    }
}
