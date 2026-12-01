import type {
    AdventureResourceNode,
    GameEventPayload,
    Vector2,
    ViewportBounds,
    WorldGraveSnapshot,
} from '@my-game-ratata/contracts'
import { Actor, Canvas, CollisionType, type Engine, vec } from 'excalibur'

import { GraveViews } from './graveViews'
import type { MapDepthProp } from './mapDepthProps'
import type { HarvestGraphics } from './tiledMap'
import { WorldInterestCache } from './worldInterest'

const logOffsetX = -24
const logOffsetY = -24
// The stump crops have different transparent padding below the roots.
const resourceGroundOffset = { thick: 13, thin: 9, normal: 8 }
type StumpWidth = 'thick' | 'thin'

interface ResourceGraphic {
    actor: Actor
    bitmap: HTMLCanvasElement
}

interface ResourceView extends ResourceGraphic {
    log?: ResourceGraphic
}

export class DepthPropViews {
    private actors = new Map<string, Actor>()
    private readonly masonryColumns = new Map<number, Actor>()
    private masonryProps: ReadonlyMap<number, MapDepthProp> | undefined
    private resources = new Map<string, ResourceView>()
    private readonly thinTrunkProps = new Set<string>()
    private readonly resourceInterest = new WorldInterestCache<AdventureResourceNode>()
    private readonly graveInterest = new WorldInterestCache<WorldGraveSnapshot>()
    private readonly graves: GraveViews
    private graphics: HarvestGraphics | undefined
    public constructor(private readonly engine: Engine) {
        this.graves = new GraveViews(engine)
    }

    public setProps(
        props: MapDepthProp[],
        graphics?: HarvestGraphics,
        masonryProps?: ReadonlyMap<number, MapDepthProp>
    ): void {
        this.dispose()
        this.graphics = graphics
        this.masonryProps = masonryProps
        for (const prop of props) {
            this.actors.set(prop.id, this.create(prop.bitmap, prop.x, prop.y, prop.baseY))
            if (prop.thinTrunk) this.thinTrunkProps.add(prop.id)
        }
        this.syncMasonryColumns()
    }

    public syncMasonryColumns(): void {
        const props = this.masonryProps
        for (const [index, actor] of this.masonryColumns) {
            if (props?.has(index)) continue
            actor.kill()
            this.masonryColumns.delete(index)
        }
        for (const [index, prop] of props ?? []) {
            if (!this.masonryColumns.has(index)) {
                this.masonryColumns.set(index, this.create(prop.bitmap, prop.x, prop.y, prop.baseY))
            }
        }
    }

    public treeCaptionPosition(
        position: Vector2,
        tree: NonNullable<GameEventPayload['treeChop']>
    ): Vector2 {
        if (tree.logLength !== undefined) {
            return {
                x: position.x + logOffsetX + (tree.logLength === 'long' ? 24 : 16),
                y: position.y + logOffsetY - 2,
            }
        }
        const height = this.graphics?.[tree.profile]?.height ?? 64
        return this.propCaptionAnchor(tree.propId) ?? { x: position.x, y: position.y + 6 - height }
    }

    public gatherCaption(
        event: GameEventPayload
    ): { position: Vector2; captionAnchor: Vector2 } | undefined {
        const { amount, position, treeChop } = event
        if (!position || (amount !== 0 && amount !== 1)) return undefined
        if (event.kind === 'tree_chop' && treeChop) {
            return { position, captionAnchor: this.treeCaptionPosition(position, treeChop) }
        }
        if (event.kind === 'stone_mine') {
            const captionAnchor = this.propCaptionAnchor(event.stoneMine?.propId) ?? {
                x: position.x,
                y: position.y - 26,
            }
            return { position, captionAnchor }
        }
        return undefined
    }

    private propCaptionAnchor(propId: string | undefined): Vector2 | undefined {
        const prop = propId === undefined ? undefined : this.actors.get(propId)
        return prop && { x: prop.pos.x + prop.width / 2, y: prop.pos.y - 2 }
    }

    public dispose(): void {
        for (const actor of this.actors.values()) actor.kill()
        this.masonryProps = undefined
        this.syncMasonryColumns()
        for (const view of this.resources.values()) this.removeResource(view)
        this.graves.dispose()
        this.actors.clear()
        this.resources.clear()
        this.thinTrunkProps.clear()
        this.resourceInterest.clear()
        this.graveInterest.clear()
        this.graphics = undefined
    }

    /** Grave identity is independent of the emptied corpse container and character body. */
    public updateGraves(graves: readonly WorldGraveSnapshot[], viewBounds?: ViewportBounds): void {
        const update = this.graveInterest.update(graves, viewBounds)
        for (const grave of update.nodes) {
            const original = grave.propId === undefined ? undefined : this.actors.get(grave.propId)
            if (original) original.graphics.isVisible = true
        }
        this.graves.update(update.nodes, this.actors, this.graphics?.grave)
        this.hideAbsentProps(update.removed, viewBounds)
    }

    public updateResources(
        nodes: readonly AdventureResourceNode[],
        viewBounds?: ViewportBounds
    ): void {
        const update = this.resourceInterest.update(nodes, viewBounds)
        this.hideAbsentProps(update.removed, viewBounds)
        const active = new Set<string>()
        for (const node of update.nodes) {
            if (this.syncResource(node)) active.add(node.id)
        }
        for (const [id, entry] of this.resources) {
            if (!active.has(id)) {
                this.removeResource(entry)
                this.resources.delete(id)
            }
        }
    }

    private hideAbsentProps(
        nodes: ReadonlyArray<{ propId?: string }>,
        viewBounds?: ViewportBounds
    ): void {
        if (viewBounds === undefined) return
        for (const node of nodes) {
            const original = node.propId === undefined ? undefined : this.actors.get(node.propId)
            if (original) original.graphics.isVisible = false
        }
    }

    private syncResource(node: AdventureResourceNode): boolean {
        if (node.source === undefined || this.showOriginalProp(node)) return false
        if (['stone', 'bush'].includes(node.source) || node.phase === 'removed') return false
        const stump =
            node.phase === 'stump' || node.treeLog !== undefined ? this.stumpWidth(node) : undefined
        const bitmap = this.graphicFor(node, stump)
        if (bitmap === undefined) return false
        let view = this.resources.get(node.id)
        if (view?.bitmap !== bitmap) {
            if (view) this.removeResource(view)
            const x = node.position.x - bitmap.width / 2
            const groundOffset = resourceGroundOffset[stump ?? 'normal']
            const y = node.position.y + groundOffset - bitmap.height
            view = { bitmap, actor: this.create(bitmap, x, y, node.position.y + 6) }
            this.resources.set(node.id, view)
        }
        this.syncLog(view, node)
        return true
    }

    private showOriginalProp({ phase, propId, treeLog }: AdventureResourceNode): boolean {
        const prop = propId === undefined ? undefined : this.actors.get(propId)
        if (prop === undefined) return false
        const standing = phase === 'ready' && treeLog === undefined
        prop.graphics.isVisible = standing
        return standing
    }

    private graphicFor(
        node: AdventureResourceNode,
        stump: StumpWidth | undefined
    ): HTMLCanvasElement | undefined {
        const graphics = this.graphics
        if (graphics === undefined) return undefined
        if (node.source === 'branches') return graphics.branches
        if (stump !== undefined) return graphics.stumps[stump]
        if (node.phase === 'ready')
            return graphics[node.treeProfile ?? node.visual ?? 'forest'] ?? graphics.forest
        return node.phase === 'growing' ? graphics.sapling : undefined
    }

    private stumpWidth({ treeSize, propId }: AdventureResourceNode): StumpWidth {
        return treeSize === 'small' || (propId !== undefined && this.thinTrunkProps.has(propId))
            ? 'thin'
            : 'thick'
    }

    private syncLog(view: ResourceView, { treeLog, position }: AdventureResourceNode): void {
        const bitmap =
            treeLog && this.graphics?.logs[treeLog.length][treeLog.mossy ? 'mossy' : 'plain']
        if (view.log?.bitmap === bitmap) return
        view.log?.actor.kill()
        if (bitmap === undefined) {
            delete view.log
            return
        }
        view.log = {
            bitmap,
            actor: this.create(
                bitmap,
                position.x + logOffsetX,
                position.y + logOffsetY,
                position.y + logOffsetY + 14
            ),
        }
    }

    private removeResource(view: ResourceView): void {
        view.actor.kill()
        view.log?.actor.kill()
    }

    private create(bitmap: HTMLCanvasElement, x: number, y: number, baseY: number): Actor {
        const actor = new Actor({
            collisionType: CollisionType.PreventCollision,
            anchor: vec(0, 0),
            pos: vec(x, y),
            width: bitmap.width,
            height: bitmap.height,
            z: baseY,
        })
        actor.graphics.use(
            new Canvas({
                width: bitmap.width,
                height: bitmap.height,
                cache: true,
                smoothing: false,
                draw: (context) => context.drawImage(bitmap, 0, 0),
            })
        )
        this.engine.add(actor)
        return actor
    }
}
