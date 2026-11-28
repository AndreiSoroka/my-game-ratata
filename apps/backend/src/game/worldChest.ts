import type {
    CharacterFacing,
    ContainerKind,
    CorpseAppearance,
    Vector2,
    WorldObjectBounds,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { InventoryItemInstance } from './inventory'

interface WorldContainerState {
    ashRemains?: {
        readyAt: number
        expiresAt: number
        death?: { actor: GameCharacter; sequence: number }
    }
    propId?: string
    bounds?: WorldObjectBounds
    title?: string
    gold?: number
    corpse?: CorpseAppearance
    contents: InventoryItemInstance[]
    id: string
    opened: boolean
    position: Vector2
}

export interface WorldCart extends WorldContainerState {
    kind: 'cart'
    facing: CharacterFacing
    locationId: string
    carrierId: string | undefined
    attachmentRevision: number
}

export type WorldChest =
    | (WorldContainerState & { kind?: Exclude<ContainerKind, 'cart'> })
    | WorldCart

export function isFixedLootContainer(chest: WorldChest): boolean {
    return chest.kind !== 'corpse' && chest.kind !== 'cart'
}
