import type { WorldObjectBounds } from './environment'
import type { Vector2 } from './index'

export const storageCapacities = {
    jar: 4,
    tub: 8,
    dresser: 12,
    barrel: 16,
    crate: 20,
} as const
export type StorageKind = keyof typeof storageCapacities

const storageKinds = new Set<string>(Object.keys(storageCapacities))
export function isStorageKind(kind: unknown): kind is StorageKind {
    return typeof kind === 'string' && storageKinds.has(kind)
}

export const CHEST_FOOTPRINT_SIZE = 16

export function containerBounds(position: Vector2): WorldObjectBounds {
    const half = CHEST_FOOTPRINT_SIZE / 2
    return {
        x: position.x - half,
        y: position.y - half,
        width: CHEST_FOOTPRINT_SIZE,
        height: CHEST_FOOTPRINT_SIZE,
    }
}
