import type { WorldObjectSnapshot } from '@my-game-ratata/contracts'
import { Actor, Color, ImageSource, vec } from 'excalibur'

import { MagicViews } from '../../src/game/runtime/magicViews'
import { readDungeonWallTrim } from '../../src/game/runtime/mapDungeonWallTrim'
import type { MapVisibility } from '../../src/game/runtime/mapVisibility'
import { SceneDungeonLighting } from '../../src/game/runtime/sceneDungeonLighting'
import { SignReadingViews } from '../../src/game/runtime/signReadingViews'
import { characterFixture, worldFixture } from '../../src/game/testing/characterFixture'
import { capture, mountEngine, pixel, startEngine } from './engineSupport'

export async function verifyDungeonLighting() {
    const run = mountEngine()
    const { engine } = run
    let position = { x: 52, y: 60 }
    const magic = new MagicViews(engine, new ImageSource('unused-fire-sheet.png'))
    const lighting = new SceneDungeonLighting(engine, () => position, magic.portalPositions)
    run.owner.addCleanup(() => lighting.dispose())
    run.owner.addCleanup(() => magic.dispose())

    try {
        await startEngine(run)
        engine.currentScene.camera.pos = vec(80, 60)
        engine.add(new Actor({ x: 80, y: 60, width: 160, height: 120, color: Color.White }))
        engine.add(new Actor({ x: 104, y: 60, width: 4, height: 4, color: Color.Red, z: 10_000 }))
        const visibility: MapVisibility = {
            width: 10,
            height: 8,
            tileWidth: 16,
            tileHeight: 16,
            solid: Array.from({ length: 80 }, (_, index) => index % 10 === 5),
        }

        const traveler = characterFixture('traveler')
        lighting.setMap([], visibility)
        lighting.sync([traveler], traveler.id)
        const dark = await capture(run, 16)

        const carried = { ...traveler, lightSource: 'lantern' as const }
        lighting.sync([carried], traveler.id)
        const lantern = await capture(run, 16)
        position = { x: 20, y: 28 }
        lighting.sync([{ ...carried, facing: 'up' }], traveler.id)
        const moved = await capture(run, 16)
        position = { x: 40, y: 60 }
        lighting.sync([{ ...carried, facing: 'right' }], traveler.id)
        const right = await capture(run, 16)
        lighting.sync([{ ...carried, facing: 'left' }], traveler.id)
        const left = await capture(run, 16)

        lighting.setMap(
            [
                { x: 70, y: 48, radius: 40 },
                { x: 104, y: 60, radius: 40 },
            ],
            visibility
        )
        lighting.sync([traveler], traveler.id)
        const torches = await capture(run, 16)
        const opening = 3 * visibility.width + 5
        visibility.solid[opening] = false
        lighting.refreshOcclusion()
        const opened = await capture(run, 16)
        visibility.solid[opening] = true

        engine.currentScene.camera.zoom = 3
        position = { x: 55, y: 48 }
        lighting.setMap([], visibility)
        lighting.sync([traveler], traveler.id)
        const portal = await capturePortal(run, magic, traveler)

        engine.currentScene.camera.zoom = 1
        lighting.setMap(undefined, visibility)
        const surface = await capture(run, 16)
        return {
            ...run.contextStatus(),
            dark: { feet: pixel(dark, 52, 60), distance: pixel(dark, 20, 28) },
            lantern: { feet: pixel(lantern, 52, 60), hiddenMarker: pixel(lantern, 104, 60) },
            moved: { feet: pixel(moved, 20, 28), old: pixel(moved, 52, 60) },
            right: [pixel(right, 72, 60)[0], pixel(right, 8, 60)[0], pixel(right, 104, 60)[0]],
            left: [pixel(left, 8, 60)[0], pixel(left, 72, 60)[0]],
            torches: { visible: pixel(torches, 70, 48), hiddenMarker: pixel(torches, 104, 60) },
            openedMarker: pixel(opened, 104, 60),
            wallFaces: {
                north: await captureWallFace(run, traveler, 'north'),
                side: await captureWallFace(run, traveler, 'side'),
            },
            corner: await captureCorner(run, traveler),
            exit: await captureExitFacade(run, traveler),
            sign: await captureSignHint(run, traveler),
            portal,
            surface: { ground: pixel(surface, 52, 60), marker: pixel(surface, 104, 60) },
        }
    } finally {
        await run.owner.cancel()
    }
}

async function captureCorner(
    run: ReturnType<typeof mountEngine>,
    traveler: ReturnType<typeof characterFixture>
) {
    const width = 10
    const height = 8
    const walls = Array<number>(width * height).fill(0)
    walls[width + 2] = 3161
    walls[width + 3] = 2050
    walls[2 * width + 2] = 3163
    let position = { x: 54, y: 58 }
    const lighting = new SceneDungeonLighting(run.engine, () => position)
    const visibility: MapVisibility = {
        width,
        height,
        tileWidth: 16,
        tileHeight: 16,
        solid: walls.map((_, index) => {
            const row = Math.floor(index / width)
            const column = index % width
            return !(row >= 3 && column >= 3) && !(row === 3 && column === 0)
        }),
        dungeonWallTrim: {
            walls,
            tiles: readDungeonWallTrim([
                { firstgid: 2048, source: 'tilesets/0x72Dungeon/dungeon.json' },
                { firstgid: 3161, source: 'tilesets/Novogorod/dungeon-wall-corners.json' },
            ]),
        },
    }
    try {
        lighting.setMap([{ x: 54, y: 51, radius: 64 }], visibility)
        lighting.sync([traveler], traveler.id)
        const inside = await capture(run, 16)
        position = { x: 8, y: 56 }
        const outside = await capture(run, 16)
        return {
            cap: pixel(inside, 45, 29)[0],
            rim: pixel(inside, 51, 29)[0],
            upright: pixel(inside, 45, 38)[0],
            behind: pixel(inside, 40, 38)[0],
            blocked: pixel(outside, 45, 38)[0],
        }
    } finally {
        lighting.dispose()
    }
}

async function captureExitFacade(
    run: ReturnType<typeof mountEngine>,
    traveler: ReturnType<typeof characterFixture>
) {
    const width = 10
    const height = 8
    let position = { x: 104, y: 66 }
    const lighting = new SceneDungeonLighting(run.engine, () => position)
    const visibility: MapVisibility = {
        width,
        height,
        tileWidth: 16,
        tileHeight: 16,
        solid: Array.from({ length: width * height }, (_, index) => {
            const row = Math.floor(index / width)
            const column = index % width
            return column === 2 || ((row === 2 || row === 3) && column !== 4 && column !== 5)
        }),
        dungeonExitFacade: { x: 64, y: 44, width: 32, height: 20 },
    }
    try {
        lighting.setMap([], visibility)
        lighting.sync([traveler], traveler.id)
        const dimRoom = await capture(run, 16)
        position = { x: 24, y: 70 }
        const occluded = await capture(run, 16)
        return {
            arch: pixel(dimRoom, 80, 46)[0],
            stair: pixel(dimRoom, 77, 61)[0],
            masonry: pixel(dimRoom, 70, 46)[0],
            beyondMasonry: pixel(dimRoom, 61, 46)[0],
            blocked: pixel(occluded, 80, 46)[0],
        }
    } finally {
        lighting.dispose()
    }
}

async function captureSignHint(
    run: ReturnType<typeof mountEngine>,
    traveler: ReturnType<typeof characterFixture>
) {
    const position = { x: 104, y: 104 }
    const reader = { ...traveler, position, facing: 'up' as const }
    const signs = new SignReadingViews(run.engine)
    const lighting = new SceneDungeonLighting(run.engine, () => position)
    const visibility: MapVisibility = {
        width: 10,
        height: 8,
        tileWidth: 16,
        tileHeight: 16,
        solid: Array<boolean>(80).fill(false),
    }
    const sign: WorldObjectSnapshot = {
        id: 'test-sign',
        kind: 'sign',
        name: 'SIGN',
        position: { x: 104, y: 84 },
        bounds: { x: 96, y: 76, width: 16, height: 16 },
        depleted: false,
    }
    try {
        signs.setMap(visibility)
        lighting.setMap([], visibility)
        lighting.sync([reader], reader.id)
        signs.update([sign], reader, () => true)
        const frame = await capture(run, 16)
        signs.update([sign], { ...reader, facing: 'down' }, () => true)
        const lookingAway = await capture(run, 16)
        return {
            background: pixel(frame, 104, 59),
            glyph: Math.max(
                ...Array.from({ length: 8 }, (_, row) =>
                    Array.from(
                        { length: 24 },
                        (_, column) => pixel(frame, 92 + column, 61 + row)[0]!
                    )
                ).flat()
            ),
            lookingAway: pixel(lookingAway, 104, 59),
        }
    } finally {
        signs.dispose()
        lighting.dispose()
    }
}

async function capturePortal(
    run: ReturnType<typeof mountEngine>,
    magic: MagicViews,
    traveler: ReturnType<typeof characterFixture>
) {
    const portal = {
        id: 'test-portal',
        locationId: 'test-dungeon',
        destinationLocationId: 'map-2-2',
        destinationName: 'Novogorod',
        position: { x: 73, y: 76 },
        expiresAt: 102_000,
    }
    const { x, y } = run.engine.worldToScreenCoordinates(vec(61.5, 74.5))
    magic.sync({ ...worldFixture([traveler]), portals: [portal] }, () => true)
    const lit = pixel(await capture(run, 16), Math.floor(x), Math.floor(y))
    magic.sync({ ...worldFixture([traveler], portal.expiresAt), portals: [portal] }, () => true)
    const expired = pixel(await capture(run, 16), Math.floor(x), Math.floor(y))
    return { lit, expired }
}

async function captureWallFace(
    run: ReturnType<typeof mountEngine>,
    traveler: ReturnType<typeof characterFixture>,
    wall: 'north' | 'side'
) {
    const orient = (x: number, y: number) => (wall === 'north' ? { x, y } : { x: y, y: x })
    const width = 10
    const height = 8
    const visibility: MapVisibility = {
        width,
        height,
        tileWidth: 16,
        tileHeight: 16,
        solid: Array.from({ length: width * height }, (_, index) => {
            const { x, y } = orient(index % width, Math.floor(index / width))
            return y === 2 || (x === 4 && y === 4)
        }),
    }
    const torch = orient(56, 40)
    const behind = orient(56, 28)
    const aroundCorner = orient(84, 76)
    const markers = [
        new Actor({ ...torch, width: 4, height: 4, color: Color.fromHex('#ffc465') }),
        new Actor({ ...behind, width: 4, height: 4, color: Color.Red }),
        new Actor({ ...aroundCorner, width: 4, height: 4, color: Color.Red }),
    ]
    for (const marker of markers) run.engine.add(marker)

    // The mounted flame is in the wall tile and the torch light originates just outside it.
    const hiddenLight = { ...behind, radius: 44 }
    let position = orient(20, 48)
    const lighting = new SceneDungeonLighting(run.engine, () => position)
    try {
        lighting.setMap([{ ...orient(56, 51), radius: 44 }, hiddenLight], visibility)
        lighting.sync([traveler], traveler.id)
        const near = await capture(run, 16)
        position = orient(20, 76)
        const far = await capture(run, 16)
        lighting.setMap([hiddenLight], visibility)
        lighting.sync([traveler], traveler.id)
        const opposite = await capture(run, 16)

        function brightness(image: ImageData, { x, y }: { x: number; y: number }): number {
            return Math.max(...pixel(image, x, y))
        }

        function sample(image: ImageData) {
            return {
                torch: pixel(image, torch.x, torch.y),
                wall: brightness(image, orient(56, 34)),
                falloff: brightness(image, orient(90, 40)),
                unlit: brightness(image, orient(108, 40)),
                behind: brightness(image, behind),
                aroundCorner: brightness(image, aroundCorner),
            }
        }

        return { near: sample(near), far: sample(far), opposite: brightness(opposite, torch) }
    } finally {
        lighting.dispose()
        for (const marker of markers) marker.kill()
    }
}
