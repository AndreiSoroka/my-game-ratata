import type { Vector2 } from '@my-game-ratata/contracts'
import { Actor, Canvas, type Engine, vec } from 'excalibur'

const markerStyles = {
    skeleton: { label: 'Скелеты', color: '#53b5ff', shape: 'circle' },
    fat_zombie: { label: 'Зомби', color: '#cc94ff', shape: 'diamond' },
    spikes: { label: 'Шипы', color: '#ffc34c', shape: 'triangle' },
    collapse: { label: 'Обвалы', color: '#ff6267', shape: 'square' },
    chest: { label: 'Сундуки', color: '#76e5a1', shape: 'chest' },
} as const

type MarkerKind = keyof typeof markerStyles
type MarkerStyle = (typeof markerStyles)[MarkerKind]

export type DungeonPreviewMarker = Vector2 & { kind: MarkerKind }

export function createDungeonMarkerLegend(markers: readonly DungeonPreviewMarker[]): HTMLElement {
    const legend = document.createElement('ul')
    legend.className = 'dungeon-preview__legend'
    legend.setAttribute('aria-label', 'Обозначения на карте')
    for (const [kind, { label, color, shape }] of Object.entries(markerStyles)) {
        const entry = document.createElement('li')
        const swatch = document.createElement('span')
        swatch.className = 'dungeon-preview__swatch'
        swatch.dataset.shape = shape
        swatch.style.backgroundColor = color
        swatch.setAttribute('aria-hidden', 'true')
        const count = markers.filter((marker) => marker.kind === kind).length
        entry.append(swatch, `${label} ${count}`)
        legend.append(entry)
    }
    return legend
}

export function addDungeonMarkers(
    engine: Engine,
    markers: readonly DungeonPreviewMarker[],
    depth: number
): () => void {
    const graphics = new Map<MarkerKind, Canvas>()
    const actors = markers.map(({ kind, x, y }) => {
        let graphic = graphics.get(kind)
        if (!graphic) {
            graphic = createMarkerGraphic(markerStyles[kind])
            graphics.set(kind, graphic)
        }
        const actor = new Actor({ pos: vec(x, y), z: depth })
        actor.graphics.use(graphic)
        engine.add(actor)
        return actor
    })
    return () => actors.forEach((actor) => actor.kill())
}

function createMarkerGraphic({ color, shape }: MarkerStyle): Canvas {
    return new Canvas({
        width: 16,
        height: 16,
        cache: true,
        smoothing: false,
        draw: (context) => {
            context.beginPath()
            switch (shape) {
                case 'circle':
                    context.arc(8, 8, 6, 0, Math.PI * 2)
                    break
                case 'diamond':
                    context.moveTo(8, 1)
                    context.lineTo(15, 8)
                    context.lineTo(8, 15)
                    context.lineTo(1, 8)
                    break
                case 'triangle':
                    context.moveTo(8, 1)
                    context.lineTo(15, 14)
                    context.lineTo(1, 14)
                    break
                case 'square':
                    context.rect(2, 2, 12, 12)
                    break
                case 'chest':
                    context.roundRect(1, 3, 14, 11, [4, 4, 1, 1])
                    break
            }
            context.closePath()
            context.lineJoin = 'round'
            context.lineWidth = 2
            context.strokeStyle = '#171422'
            context.fillStyle = color
            context.fill()
            context.stroke()
            if (shape === 'chest') {
                context.fillStyle = context.strokeStyle
                context.fillRect(1, 7, 14, 1)
                context.fillRect(7, 6, 2, 4)
            }
        },
    })
}
