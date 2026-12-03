import type { CharacterSnapshot, Vector2, WorldObjectSnapshot } from '@my-game-ratata/contracts'
import { Actor, Canvas, type Engine, vec } from 'excalibur'

import { tLocalized } from '@/shared/lib/i18n'

import type { MapVisibility } from './mapVisibility'
import { dungeonDarknessDepth } from './sceneDungeonLighting'
import { nearestWorldLabel } from './signReading'

/** One nearby world label for signs and mastery stones. */
export class SignReadingViews {
    private readonly label: Actor
    private displayedText = ''
    private map: MapVisibility | undefined

    public constructor(engine: Engine) {
        this.label = new Actor({ z: dungeonDarknessDepth + 1 })
        this.label.graphics.anchor = vec(0.5, 1)
        this.clear()
        engine.add(this.label)
    }

    public setMap(map: MapVisibility): void {
        this.map = map
        this.clear()
    }

    public update(
        objects: WorldObjectSnapshot[],
        player: CharacterSnapshot | undefined,
        isPositionVisible: (position: Vector2) => boolean
    ): void {
        const object = nearestWorldLabel(objects, player, this.map, isPositionVisible)
        if (!object) {
            this.clear()
            return
        }
        const text = tLocalized(object.nameMessage, object.name)
        if (this.displayedText !== text) {
            this.label.graphics.use(readingGraphic(text))
            this.displayedText = text
        }
        this.label.pos = vec(object.position.x, object.bounds.y - 4)
        this.label.graphics.isVisible = true
    }

    public dispose(): void {
        this.clear()
        this.map = undefined
        this.label.kill()
    }

    private clear(): void {
        this.displayedText = ''
        this.label.graphics.isVisible = false
    }
}

/** Cache the raster once per name, with fill drawn after the contrasting background. */
function readingGraphic(text: string): Canvas {
    const width = 128
    const height = 14
    return new Canvas({
        width,
        height,
        cache: true,
        smoothing: false,
        draw: (context) => {
            context.font = '500 8px system-ui, sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            const textWidth = Math.min(width - 10, Math.ceil(context.measureText(text).width))
            context.fillStyle = '#172318'
            context.fillRect((width - textWidth - 10) / 2, 0, textWidth + 10, height)
            context.fillStyle = 'rgba(255, 240, 197, 0.85)'
            context.fillText(text, width / 2, height / 2, width - 10)
        },
    })
}
