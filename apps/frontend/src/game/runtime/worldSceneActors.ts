import type {
    AdventureResourceNode,
    CharacterFacing,
    FarmPlotSnapshot,
    GameLocale,
    ItemId,
    WorldChestSnapshot,
    WorldItemSnapshot,
} from '@my-game-ratata/contracts'
import {
    Actor,
    Color,
    type Engine,
    Font,
    type ImageSource,
    Label,
    Rectangle,
    Sprite,
    vec,
} from 'excalibur'

import { gameLocale, tGame } from '@/shared/lib/i18n'

import { herbItemForNode } from '../assets/herbAppearance'
import { FarmViews } from './farmViews'

interface ResourceBundle {
    actor: Actor
    label?: Label
    herbItem?: ItemId
}

interface ItemBundle {
    actor: Actor
    itemId: ItemId
}

interface ChestBundle {
    actor: Actor
    state: WorldChestSnapshot['state']
    facing?: CharacterFacing
}

const cartFrame: Record<CharacterFacing, number> = { up: 0, right: 1, down: 2, left: 3 }

export interface WorldSceneImages {
    cartImage?: ImageSource
    chestImage: ImageSource
    farmImage: ImageSource
}

export class WorldSceneActors {
    private readonly farmViews: FarmViews
    private readonly resources = new Map<string, ResourceBundle>()
    private resourceLocale: GameLocale | undefined
    private readonly chestActors = new Map<string, ChestBundle>()
    private readonly engine: Engine
    private readonly itemActors = new Map<string, ItemBundle>()
    private readonly itemImages: Map<ItemId, ImageSource>

    public constructor(
        engine: Engine,
        itemImages: Map<ItemId, ImageSource>,
        private readonly images: WorldSceneImages
    ) {
        this.engine = engine
        this.farmViews = new FarmViews(engine, images.farmImage)
        this.itemImages = itemImages
    }

    public update(
        items: WorldItemSnapshot[],
        chests: WorldChestSnapshot[],
        nodes: AdventureResourceNode[] = [],
        farmPlots: FarmPlotSnapshot[] = [],
        serverTime = 0
    ): void {
        this.farmViews.update(farmPlots, serverTime)
        this.updateResources(nodes)
        this.updateItems(items)
        this.updateChests(chests.filter((chest) => chest.kind !== 'barrel'))
    }

    private updateResources(nodes: AdventureResourceNode[]): void {
        const active = nodes.filter((node) => node.remaining > 0 && node.source === undefined)
        const ids = new Set(active.map((node) => node.id))
        for (const [id, resource] of this.resources) {
            if (!ids.has(id)) {
                resource.actor.kill()
                this.resources.delete(id)
            }
        }
        const localeChanged = this.resourceLocale !== gameLocale.value
        this.resourceLocale = gameLocale.value
        const colors = {
            fiber: '#ceb378',
            wood: '#825138',
            grain: '#e8c26c',
            scrap: '#9aadb9',
            iron_ore: '#ad6d51',
            stone: '#9b9a92',
            sapling: '#6caa53',
            brushwood: '#9c774e',
        }
        for (const node of active) {
            const resource = this.resources.get(node.id)
            if (resource) {
                if (node.kind === 'herbs') {
                    const herbItem = herbItemForNode(node)
                    if (resource.herbItem !== herbItem) {
                        this.applyItemGraphic(resource.actor, herbItem)
                        resource.herbItem = herbItem
                    }
                } else if (localeChanged && resource.label) {
                    resource.label.text = tGame(`game.canvas.${node.kind}`)
                }
                continue
            }
            const actor = new Actor({
                pos: vec(node.position.x, node.position.y),
                z: node.position.y,
            })
            const bundle: ResourceBundle = { actor }
            if (node.kind === 'herbs') {
                const herbItem = herbItemForNode(node)
                this.applyItemGraphic(actor, herbItem)
                bundle.herbItem = herbItem
            } else {
                actor.graphics.use(
                    new Rectangle({ width: 9, height: 7, color: Color.fromHex(colors[node.kind]) })
                )
                bundle.label = new Label({
                    text: tGame(`game.canvas.${node.kind}`),
                    pos: vec(-12, -12),
                    font: new Font({ size: 7, color: Color.White }),
                })
                actor.addChild(bundle.label)
            }
            this.engine.add(actor)
            this.resources.set(node.id, bundle)
        }
    }

    private updateItems(items: WorldItemSnapshot[]): void {
        const liveIds = new Set(items.map((item) => item.id))

        for (const [id, bundle] of this.itemActors) {
            if (!liveIds.has(id)) {
                this.engine.remove(bundle.actor)
                this.itemActors.delete(id)
            }
        }

        for (const item of items) {
            const bundle = this.getItemBundle(item)
            bundle.actor.pos = vec(item.position.x, item.position.y)
            bundle.actor.z = item.position.y - 1

            if (bundle.itemId !== item.itemId) {
                this.applyItemGraphic(bundle.actor, item.itemId)
                bundle.itemId = item.itemId
            }
        }
    }

    private updateChests(chests: WorldChestSnapshot[]): void {
        const liveIds = new Set(chests.map((chest) => chest.id))

        for (const [id, bundle] of this.chestActors) {
            if (!liveIds.has(id)) {
                this.engine.remove(bundle.actor)
                this.chestActors.delete(id)
            }
        }

        for (const chest of chests) {
            const bundle = this.getChestBundle(chest)
            bundle.actor.pos = vec(chest.position.x, chest.position.y)
            bundle.actor.z =
                chest.kind === 'cart' && chest.bounds
                    ? chest.bounds.y + chest.bounds.height / 2
                    : chest.position.y

            if (bundle.state !== chest.state || bundle.facing !== chest.facing) {
                this.applyContainerGraphic(bundle.actor, chest)
                bundle.state = chest.state
                bundle.facing = chest.facing
            }
        }
    }

    private getItemBundle(item: WorldItemSnapshot): ItemBundle {
        const existing = this.itemActors.get(item.id)

        if (existing !== undefined) {
            return existing
        }

        const actor = new Actor({
            anchor: vec(0.5, 0.5),
            height: 16,
            width: 16,
        })
        this.applyItemGraphic(actor, item.itemId)
        const bundle = { actor, itemId: item.itemId }
        this.itemActors.set(item.id, bundle)
        this.engine.add(actor)

        return bundle
    }

    private getChestBundle(chest: WorldChestSnapshot): ChestBundle {
        const existing = this.chestActors.get(chest.id)

        if (existing !== undefined) {
            return existing
        }

        const cart = chest.kind === 'cart'
        const actor = new Actor({
            anchor: vec(0.5, cart ? 0.5 : 0.75),
            height: cart ? 24 : 16,
            width: cart ? 24 : 16,
        })
        this.applyContainerGraphic(actor, chest)
        const bundle = { actor, state: chest.state, facing: chest.facing }
        this.chestActors.set(chest.id, bundle)
        this.engine.add(actor)

        return bundle
    }

    private applyContainerGraphic(actor: Actor, chest: WorldChestSnapshot): void {
        if (chest.kind !== 'cart') {
            actor.graphics.use(chestSprite(this.images.chestImage, chest.state))
        } else if (this.images.cartImage) {
            actor.graphics.use(
                new Sprite({
                    image: this.images.cartImage,
                    sourceView: {
                        height: 24,
                        width: 24,
                        x: 24 * cartFrame[chest.facing ?? 'right'],
                        y: 0,
                    },
                })
            )
        }
    }

    private applyItemGraphic(actor: Actor, itemId: ItemId): void {
        const image = this.itemImages.get(itemId)

        if (image !== undefined) {
            actor.graphics.use(image.toSprite())
        }
    }
}

function chestSprite(image: ImageSource, state: WorldChestSnapshot['state']): Sprite {
    return new Sprite({
        image,
        sourceView: {
            height: 16,
            width: 16,
            x: state === 'open' ? 48 : 0,
            y: 0,
        },
    })
}
