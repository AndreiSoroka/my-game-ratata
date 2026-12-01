import type { Vector2, WorldObjectBounds } from '@my-game-ratata/contracts'

import type { MapDepthProp } from './mapDepthProps'
import type { TiledLandmark } from './mapLandmarks'
import type { MapVisibility } from './mapVisibility'

export interface DungeonDoorArt {
    ids: ReadonlySet<string>
    open: HTMLCanvasElement
    closed: HTMLCanvasElement
}

export interface DungeonRaisedSurface {
    cells: readonly number[]
    silhouette: Path2D
}

export function readDungeonArt(
    visibility: MapVisibility,
    props: readonly MapDepthProp[],
    doors: ReadonlyMap<string, TiledLandmark>,
    atlas?: HTMLImageElement
): DungeonDoorArt | undefined {
    if (!atlas) return undefined

    const { width, tileWidth, tileHeight } = visibility
    const cellAt = (x: number, y: number) =>
        Math.floor(y / tileHeight) * width + Math.floor(x / tileWidth)
    const columnFootprints = new Map<number, WorldObjectBounds>()
    const surfaces: DungeonRaisedSurface[] = []
    for (const prop of props) {
        if (prop.kind !== 'dungeon-column') continue
        const cell = cellAt(prop.x, prop.baseY)
        // The twelve-pixel stone plinth ends at baseY. Stray pixels below are its shadow.
        columnFootprints.set(cell, { x: prop.x + 2, y: prop.baseY - 4, width: 12, height: 4 })
        surfaces.push({ cells: [cell], silhouette: opaqueSilhouette(prop.bitmap, prop) })
    }

    visibility.dungeonColumnFootprints = columnFootprints
    visibility.dungeonRaisedSurfaces = surfaces
    if (doors.size === 0) return undefined

    const open = doorBitmap(atlas, 80)
    const closed = doorBitmap(atlas, 32)
    for (const { x, y } of doors.values()) {
        const cells = [cellAt(x, y), cellAt(x + tileWidth, y)]
        const position = { x, y: y + tileHeight - closed.height }
        surfaces.push({ cells, silhouette: opaqueSilhouette(closed, position) })
    }
    return { ids: new Set(doors.keys()), open, closed }
}

function doorBitmap(atlas: HTMLImageElement, x: number): HTMLCanvasElement {
    const bitmap = document.createElement('canvas')
    bitmap.width = 32
    bitmap.height = 48
    const { width, height } = bitmap
    bitmap.getContext('2d')?.drawImage(atlas, x, 224, width, height, 0, 0, width, height)
    return bitmap
}

function opaqueSilhouette(bitmap: HTMLCanvasElement, { x, y }: Vector2): Path2D {
    const { width, height } = bitmap
    const pixels = bitmap.getContext('2d')?.getImageData(0, 0, width, height).data
    const path = new Path2D()
    if (!pixels) return path
    // Cover only opaque sprite pixels, leaving the floor behind transparent pixels in shadow.
    for (let row = 0; row < height; row++) {
        let start = 0
        for (let col = 0; col <= width; col++) {
            if (col < width && pixels[(row * width + col) * 4 + 3] === 255) continue
            if (col > start) path.rect(x + start, y + row, col - start, 1)
            start = col + 1
        }
    }
    return path
}
