import type {
    CharacterFacing,
    ContainerKind,
    ContainerLabel,
    CorpseAppearance,
    LocalizedMessage,
    Vector2,
    WorldObjectBounds,
} from '@my-game-ratata/contracts'
import { legacyContainerTitle } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { displayVisualId } from './characterAppearance'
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
    label?: ContainerLabel
    titleMessage?: LocalizedMessage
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

export function snapshotContainerLabel(chest: WorldChest) {
    return {
        ...(chest.label === undefined ? {} : { label: chest.label }),
        ...(chest.titleMessage === undefined
            ? {}
            : { titleMessage: chest.titleMessage }),
    }
}

export function createWorldCorpse(
    target: GameCharacter,
    id: string,
    contents: WorldChest['contents'],
    gold: number
): WorldChest {
    const label: ContainerLabel = {
        kind: 'bodyOf',
        characterId: target.id,
        nickname: target.nickname,
    }
    return {
        id,
        kind: 'corpse',
        title: legacyContainerTitle(label),
        label,
        contents,
        gold,
        opened: false,
        position: { ...target.position },
        corpse: {
            characterId: target.id,
            visualId: displayVisualId(target),
            facing: target.facing,
        },
    }
}
