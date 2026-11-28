import type {
    AdventureResourceNode,
    CharacterAutoAction,
    CharacterControlSnapshot,
    CharacterSnapshot,
    ItemId,
    Vector2,
} from '@my-game-ratata/contracts'
import { Actor, Canvas, type Engine, GraphicsGroup, type ImageSource, vec } from 'excalibur'

import { hotbarGlyphs } from '@/entities/quick-actions'

import { characterOverhead } from './characterPresentationGeometry'

type Icon = { itemId: ItemId } | { glyph: string }
const gatherGlyph = hotbarGlyphs.pommel_strike
const controlGlyphs: Partial<Record<CharacterControlSnapshot['mode'], string>> = {
    attack: '⚔',
    follow: '➤',
    route: hotbarGlyphs.lunge,
}

function actionIcon(
    player: CharacterSnapshot,
    nodes: readonly AdventureResourceNode[]
): Icon | undefined {
    const control = player.control
    if (!control) return undefined
    if (control.furnace) return { glyph: hotbarGlyphs.spark }
    const glyph = controlGlyphs[control.mode]
    if (glyph) return { glyph }
    const action = control.action
    switch (action?.kind) {
        case 'attack':
            return action.once ? undefined : { glyph: '⚔' }
        case 'ability':
            return { glyph: hotbarGlyphs[action.abilityId] }
        case 'prayer':
            return { glyph: hotbarGlyphs[action.abilityId ?? 'pray'] }
        case 'plant_tree':
            return { itemId: 'sapling' }
        case 'gather':
            return gatheringIcon(action, nodes)
        default:
            return undefined
    }
}

function gatheringIcon(
    action: Extract<CharacterAutoAction, { kind: 'gather' }>,
    nodes: readonly AdventureResourceNode[]
): Icon {
    const kind = nodes.find(({ id }) => id === action.nodeId)?.kind
    if (kind === 'wood' || (action.operation !== undefined && action.operation !== 'harvest'))
        return { itemId: 'axe' }
    if (kind === 'stone' || kind === 'iron_ore') return { itemId: 'pickaxe' }
    if (kind === 'brushwood') return { itemId: 'brushwood' }
    return { glyph: gatherGlyph }
}

/** One scene-owned indicator, bound only to the locally controlled character. */
export class AutoActionView {
    private readonly graphics = new Map<string, Canvas | GraphicsGroup>()
    private actor: Actor | undefined
    private player: CharacterSnapshot | undefined
    private graphicKey: string | undefined

    public constructor(
        private readonly engine: Engine,
        private readonly itemImages: ReadonlyMap<ItemId, ImageSource>,
        private readonly characterPosition: (id: string) => Vector2 | undefined
    ) {}

    public sync(
        player: CharacterSnapshot | undefined,
        nodes: readonly AdventureResourceNode[]
    ): void {
        const icon =
            player?.connected && player.alive && !player.tags.includes('offline')
                ? actionIcon(player, nodes)
                : undefined
        if (!player || !icon) {
            this.clear()
            return
        }
        if (!this.actor) {
            this.actor = new Actor({ anchor: vec(0.5, 1) })
            this.engine.add(this.actor)
        }
        this.player = player
        const key = 'itemId' in icon ? icon.itemId : icon.glyph
        if (key !== this.graphicKey) {
            let graphic = this.graphics.get(key)
            if (!graphic) {
                graphic = this.createGraphic(icon)
                this.graphics.set(key, graphic)
            }
            this.actor.graphics.use(graphic)
            this.graphicKey = key
        }
        this.actor.graphics.isVisible = true
        this.reposition()
    }

    public reposition(): void {
        if (!this.actor || !this.player) return
        const position = this.characterPosition(this.player.id) ?? this.player.position
        this.actor.pos = vec(position.x, position.y - characterOverhead(this.player.visualId).top)
        this.actor.z = position.y + 33
    }

    public clear(): void {
        this.player = undefined
        if (this.actor) this.actor.graphics.isVisible = false
    }

    public dispose(): void {
        this.clear()
        this.actor?.kill()
        this.actor = undefined
        this.graphicKey = undefined
        this.graphics.clear()
    }

    private createGraphic(icon: Icon): Canvas | GraphicsGroup {
        if ('glyph' in icon) return badgePlate(icon.glyph)
        const image = this.itemImages.get(icon.itemId)
        if (!image) return badgePlate(gatherGlyph)
        return new GraphicsGroup({
            members: [
                { offset: vec(0, 0), graphic: badgePlate() },
                {
                    offset: vec(3, 3),
                    graphic: image.toSprite({ destSize: { width: 12, height: 12 } }),
                },
            ],
        })
    }
}

function badgePlate(glyph?: string): Canvas {
    return new Canvas({
        width: 18,
        height: 18,
        cache: true,
        smoothing: false,
        draw(context) {
            context.beginPath()
            context.arc(9, 9, 8, 0, 2 * Math.PI)
            context.fillStyle = '#253230'
            context.fill()
            context.strokeStyle = '#e5cc97'
            context.stroke()
            if (glyph) {
                context.fillStyle = '#fff2cf'
                context.font = '12px system-ui, sans-serif'
                context.textAlign = 'center'
                context.textBaseline = 'middle'
                context.fillText(glyph, 9, 9)
            }
        },
    })
}
