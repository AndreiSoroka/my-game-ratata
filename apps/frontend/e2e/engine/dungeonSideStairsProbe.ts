import { DUNGEON_MASONRY_FIRST_GID, DUNGEON_MASONRY_SOURCE } from '@my-game-ratata/contracts'
import { vec } from 'excalibur'

import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap, type RenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { type LoadedTileset, loadTileset } from '../../src/game/runtime/tiledMapAssets'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { dungeonFrame } from './dungeonLandingProbe'
import { mountEngine, startEngine } from './engineSupport'

export interface SideStairView {
    asset: string
    x: number
    y: number
    entry: 'east' | 'west'
    below?: boolean
}

export async function verifyDungeonSideStairs(views: SideStairView[]) {
    const run = mountEngine()
    let position = { x: 0, y: 0 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const nativeCaps = await loadTileset('/game/map/', {
            firstgid: DUNGEON_MASONRY_FIRST_GID,
            source: DUNGEON_MASONRY_SOURCE,
        })
        const readCoping = copingReader(nativeCaps)
        await startEngine(run)
        const observer = characterFixture('dungeon-side-stair-observer', { lightSource: 'lantern' })
        const captures = []
        for (const { asset, x, y, entry, below } of views) {
            const map = await loadRenderedTiledMap('/game/map', asset)
            const rawCoping = readCoping(map, x, y)
            const front = (y / map.tileHeight + 1) * map.width + x / map.tileWidth
            // Repainting the treads must restore the cap from the wall in the row below.
            const repainted = map.applyDungeonReveals?.([
                {
                    id: 'repaint-side-stair-front',
                    cells: [
                        { index: front, floorGid: 0, wallGid: 0, solid: false, surfaceGid: 2177 },
                    ],
                },
            ])
            const redrawnCoping = repainted === true && readCoping(map, x, y)
            scene.setMap(map)
            run.engine.currentScene.camera.pos = vec(x + 16, y + 12)
            run.engine.currentScene.camera.zoom = 1.5
            const east = entry === 'east'
            position = below ? { x: x + 17, y: y + 62 } : { x: x + (east ? 41 : -9), y: y + 16 }
            const facing = below ? 'up' : east ? 'left' : 'right'
            scene.updateLighting([{ ...observer, facing }], observer.id)
            run.clock.step(16)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            const pixels = (columns: number[], rows: number[]) =>
                columns.map((dx) => Math.max(...rows.map((dy) => colorAt(x + dx, y + dy)[0]!)))
            captures.push({
                imageUrl,
                rawCoping,
                redrawnCoping,
                upperCap: pixels([3, 14, 19, 28], [-15, -14, -13, -12]),
                upperMasonry: pixels([5, 14, 21, 28], [-8, -7, -4]),
                lowerCap: pixels([7, 14, 23, 30], [28, 29, 30, 31]),
                lowerMasonry: pixels([5, 14, 21, 28], [37, 40, 44]),
                outside: pixels([east ? -10 : 41], [7, 9]),
            })
        }
        return { ...run.contextStatus(), captures }
    } finally {
        await run.owner.cancel()
    }
}

function copingReader({ image, tileset, firstgid }: LoadedTileset) {
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const atlas = canvas.getContext('2d')
    if (!atlas) throw new Error('Stair cap atlas readback context is missing')
    atlas.drawImage(image, 0, 0)
    return (map: RenderedTiledMap, x: number, y: number) => {
        const context = map.bitmap.getContext('2d')
        const walls = map.visibility.dungeonMasonry?.walls
        if (!context || !walls) throw new Error('Stair cap bitmap readback is missing')
        const width = map.tileWidth
        const bottom = y + 2 * map.tileHeight
        const capHeight = tileset.tileheight - map.tileHeight
        const donor = (bottom / map.tileHeight) * map.width + x / width
        return [0, 1].every((offset) => {
            const tile = walls[donor + offset]! - firstgid
            const capX = (tile % tileset.columns) * width
            const capY = Math.floor(tile / tileset.columns) * tileset.tileheight
            const expected = atlas.getImageData(capX, capY, width, capHeight).data
            const actual = context.getImageData(
                x + offset * width,
                bottom - capHeight,
                width,
                capHeight
            ).data
            return actual.every((value, index) => value === expected[index])
        })
    }
}
