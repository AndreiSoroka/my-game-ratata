import type { CharacterSnapshot, Vector2 } from '@my-game-ratata/contracts'
import { type Engine, ImageSource, type Loadable, vec } from 'excalibur'

import { characterCatalog } from '../assets/characterCatalog'
import { CharacterGraphics } from '../runtime/characterGraphics'
import { createBundle, positionCharacterBundle } from '../runtime/characterViewBundle'
import { DepthPropViews } from '../runtime/depthPropViews'
import { DoorViews } from '../runtime/doorViews'
import { EngineAssetLoader } from '../runtime/engineRun'
import { updateObstacleVisibility } from '../runtime/mapVisibility'
import { SceneMapView } from '../runtime/sceneMapActor'
import { characterFixture } from '../testing/characterFixture'
import { createDungeonBudgetReport } from './dungeonPreviewBudget'
import {
    type DungeonPreviewMap,
    type DungeonPreviewParameters,
    loadDungeonPreview,
} from './dungeonPreviewMap'
import { addDungeonMarkers, createDungeonMarkerLegend } from './dungeonPreviewMarkers'
import { renderExcaliburPreview } from './excaliburPreview'
import { createCanvas, createSheet } from './renderExcaliburStory'

export interface DungeonPreviewOptions extends DungeonPreviewParameters {
    showEncounters: boolean
    portableLight: NonNullable<CharacterSnapshot['lightSource']> | 'none'
    wallLights: boolean
}

const profileLabels = {
    skeletons: 'Скелеты',
    traps: 'Ловушки',
    mixed: 'Смешанный',
}
const sizeLabels = { small: 'Малый', medium: 'Средний', large: 'Большой' }
const viewWidth = 1024
const viewHeight = 640
const directions = {
    up: { x: 0, y: -1 },
    right: { x: 1, y: 0 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
} as const
const keyDirections: Readonly<Record<string, CharacterSnapshot['facing']>> = {
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowDown: 'down',
    KeyS: 'down',
    ArrowLeft: 'left',
    KeyA: 'left',
}

export function renderDungeonPreview(
    storyCanvas: HTMLElement,
    options: DungeonPreviewOptions,
    mode: 'overview' | 'lighting'
): HTMLElement {
    return renderExcaliburPreview(storyCanvas, () => {
        const lighting = mode === 'lighting'
        const canvas = createCanvas(viewWidth, viewHeight)
        canvas.tabIndex = 0
        canvas.setAttribute('aria-label', lighting ? 'Освещение подземелья' : 'Карта подземелья')
        canvas.dataset.seed = options.seed
        canvas.dataset.dungeonDoors = options.doorsOpen ? 'open' : 'authored'
        if (lighting) canvas.dataset.dungeonLight = options.portableLight
        const panel = document.createElement('section')
        panel.className = 'dungeon-preview'
        const status = document.createElement('output')
        status.textContent = 'Генерация этажа…'
        const help = document.createElement('p')
        help.textContent = lighting
            ? 'Клик по полу ставит героя в точку проверки. Стрелки или WASD двигают героя.'
            : 'Клик приближает участок карты. Стрелки или WASD перемещают камеру.'
        const toolbar = document.createElement('div')
        toolbar.className = 'dungeon-preview__toolbar'
        panel.append(status, toolbar, canvas, help)
        const mapLoadable: Loadable<DungeonPreviewMap | undefined> = {
            data: undefined,
            get isLoaded() {
                return this.data !== undefined
            },
            async load() {
                this.data = await loadDungeonPreview(options)
                return this.data
            },
        }
        const player = lighting ? new ImageSource(characterCatalog.player.src) : undefined
        let dispose: (() => void) | undefined
        return {
            container: panel,
            canvas,
            loader: new EngineAssetLoader({
                loadables: player ? [mapLoadable, player] : [mapLoadable],
            }),
            addActors: (engine) => {
                const loaded = mapLoadable.data
                if (!loaded) throw new Error('Этаж подземелья не загрузился')
                const { floor, depth, floorSize, roomCount, profile, markers, pointReport } = loaded
                const floorType = !lighting && profile ? ` · Тип: ${profileLabels[profile]}` : ''
                status.textContent = `Этаж ${floor} из ${depth} · Базовый размер: ${sizeLabels[options.size]} · Размер этажа: ${sizeLabels[floorSize]} · Комнат: ${roomCount}${floorType}`
                if (!lighting) {
                    if (options.showEncounters) canvas.before(createDungeonMarkerLegend(markers))
                    if (pointReport) canvas.before(createDungeonBudgetReport(pointReport))
                }
                canvas.dataset.dungeonFloor = String(floor)
                dispose = attachDungeonPreview(engine, canvas, toolbar, loaded, options, player)
            },
            cleanup: () => dispose?.(),
        }
    })
}

function attachDungeonPreview(
    engine: Engine,
    canvas: HTMLCanvasElement,
    toolbar: HTMLElement,
    { map, entry, doors, reveals, markers }: DungeonPreviewMap,
    options: DungeonPreviewOptions,
    player?: ImageSource
): () => void {
    const lighting = player !== undefined
    const observer = characterFixture('dungeon-preview', {
        position: entry,
        facing: 'up',
        lightSource: options.portableLight === 'none' ? undefined : options.portableLight,
    })
    const scene = new SceneMapView(engine, () => observer.position)
    const props = new DepthPropViews(engine)
    const doorViews = new DoorViews(engine)
    const { visibility } = map
    scene.setMap({
        ...map,
        dungeonLights: lighting ? (options.wallLights ? map.dungeonLights : []) : undefined,
    })
    scene.revealDungeon(reveals)
    props.setProps(map.depthProps, map.harvestGraphics, map.dungeonMasonryColumns?.props)
    doorViews.setMap(map.facadeDoorIds, map.dungeonDoorArt)
    doorViews.update(doors, () => true)
    if (updateObstacleVisibility(visibility, [], undefined, doors)) scene.refreshDungeonOcclusion()
    const refreshPlayer = player ? attachObserver(engine, scene, observer, player) : undefined
    const removeMarkers =
        !lighting && options.showEncounters
            ? addDungeonMarkers(engine, markers, map.worldHeight + 1)
            : undefined
    const fixtures = engine.on('preupdate', () => scene.syncDungeonFixtures(engine.clock.now()))
    const move = (point: Vector2, facing: CharacterSnapshot['facing'] = observer.facing) => {
        const x = Math.floor(point.x / visibility.tileWidth)
        const y = Math.floor(point.y / visibility.tileHeight)
        observer.facing = facing
        if (
            x >= 0 &&
            y >= 0 &&
            x < visibility.width &&
            y < visibility.height &&
            visibility.solid[y * visibility.width + x] === false
        ) {
            observer.position = {
                x: (x + 0.5) * visibility.tileWidth,
                y: (y + 0.5) * visibility.tileHeight,
            }
        }
        refreshPlayer?.()
        return observer.position
    }
    const disconnect = bindDungeonNavigation(
        engine,
        canvas,
        toolbar,
        map,
        entry,
        lighting ? move : undefined
    )
    return () => {
        removeMarkers?.()
        disconnect()
        fixtures.close()
        scene.dispose()
        props.dispose()
        doorViews.clear()
    }
}

function attachObserver(
    engine: Engine,
    scene: SceneMapView,
    observer: CharacterSnapshot,
    image: ImageSource
): () => void {
    const bundle = createBundle()
    const graphics = new CharacterGraphics(
        new Map([['player', createSheet(characterCatalog.player, image)]])
    )
    const refresh = () => {
        positionCharacterBundle(bundle, observer.position, observer)
        graphics.update(bundle.body, observer, engine.clock.now())
        scene.updateLighting([observer], observer.id)
    }
    refresh()
    engine.add(bundle.body)
    return refresh
}

function bindDungeonNavigation(
    engine: Engine,
    canvas: HTMLCanvasElement,
    toolbar: HTMLElement,
    map: DungeonPreviewMap['map'],
    entry: Vector2,
    moveObserver?: (point: Vector2, facing?: CharacterSnapshot['facing']) => Vector2
): () => void {
    const camera = engine.currentScene.camera
    const { worldWidth, worldHeight, tileWidth, tileHeight } = map
    const { center, fitZoom } = overviewFrame(map)
    let position = entry
    const show = (point: Vector2, zoom: number) => {
        const target = vec(
            Math.min(worldWidth, Math.max(0, point.x)),
            Math.min(worldHeight, Math.max(0, point.y))
        )
        camera.zoom = zoom
        camera.pos = target
        canvas.dataset.dungeonFocus = `${Math.floor(target.x / tileWidth)},${Math.floor(target.y / tileHeight)}`
    }
    const overview = () => show(center, fitZoom)
    const focus = (point: Vector2, zoom: number, facing?: CharacterSnapshot['facing']) => {
        position = moveObserver ? moveObserver(point, facing) : point
        show(position, zoom)
    }
    if (moveObserver) show(entry, 3)
    else overview()

    const listeners = new AbortController()
    const { signal } = listeners
    canvas.addEventListener(
        'click',
        (event) => {
            const bounds = canvas.getBoundingClientRect()
            focus(
                engine.screenToWorldCoordinates(
                    vec(
                        ((event.clientX - bounds.left) * viewWidth) / bounds.width,
                        ((event.clientY - bounds.top) * viewHeight) / bounds.height
                    )
                ),
                Math.max(camera.zoom, 3)
            )
        },
        { signal }
    )
    canvas.addEventListener(
        'keydown',
        (event) => {
            const facing = keyDirections[event.code]
            if (!facing) return
            event.preventDefault()
            const { x, y } = directions[facing]
            const origin = moveObserver ? position : camera.pos
            focus(
                { x: origin.x + x * tileWidth, y: origin.y + y * tileHeight },
                camera.zoom,
                facing
            )
        },
        { signal }
    )
    for (const [label, action] of [
        ['Весь этаж', overview],
        ['Приблизить', () => show(camera.pos, Math.min(5, camera.zoom * 1.5))],
        ['Отдалить', () => show(camera.pos, Math.max(fitZoom, camera.zoom / 1.5))],
    ] as const) {
        const button = document.createElement('button')
        button.textContent = label
        button.type = 'button'
        button.addEventListener('click', action, { signal })
        toolbar.append(button)
    }
    return () => listeners.abort()
}

function overviewFrame({
    width,
    height,
    tileWidth,
    tileHeight,
    visibility,
}: DungeonPreviewMap['map']) {
    let left = width
    let right = 0
    let top = height
    let bottom = 0
    for (const [index, solid] of visibility.solid.entries()) {
        if (solid) continue
        const x = index % width
        const y = Math.floor(index / width)
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y + 1)
    }
    return {
        center: { x: ((left + right) * tileWidth) / 2, y: ((top + bottom) * tileHeight) / 2 },
        fitZoom: Math.min(
            viewWidth / ((right - left + 6) * tileWidth),
            viewHeight / ((bottom - top + 6) * tileHeight),
            3
        ),
    }
}
