import {
    type AdventureResourceNode,
    type CharacterFacing,
    type FarmPlotSnapshot,
    type GameLocale,
    isStorageKind,
    type ItemId,
    type Vector2,
    type WorldChestSnapshot,
    type WorldItemSnapshot,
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

import { plantFrameFor, plantFrameSource } from '../assets/worldPlantAppearance'
import {
    type CartCarrier,
    type CartTowView,
    observeCartTow,
    renderedTowPosition,
} from './cartTowView'
import { FarmViews } from './farmViews'

interface ResourceBundle {
    actor: Actor
    label?: Label
    plantFrame?: number
}

interface ItemBundle {
    actor: Actor
    itemId: ItemId
}

interface ChestBundle {
    actor: Actor
    kind: WorldChestSnapshot['kind']
    state: WorldChestSnapshot['state']
    facing?: CharacterFacing
    tow?: CartTowView
}

interface WorldSceneSnapshot {
    items: WorldItemSnapshot[]
    chests: WorldChestSnapshot[]
    characters?: readonly CartCarrier[]
    adventure?: { resourceNodes: AdventureResourceNode[]; farmPlots?: FarmPlotSnapshot[] }
    serverTime?: number
}

const cartFrame: Record<CharacterFacing, number> = { up: 0, right: 1, down: 2, left: 3 }

export interface WorldSceneImages {
    cartImage?: ImageSource
    chestImage: ImageSource
    farmImage: ImageSource
    plantImage: ImageSource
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
        private readonly images: WorldSceneImages,
        private readonly characterPosition: (id: string) => Vector2 | undefined = () => undefined
    ) {
        this.engine = engine
        this.farmViews = new FarmViews(engine, images.farmImage)
        this.itemImages = itemImages
    }

    public update(
        { items, chests, characters = [], adventure, serverTime = 0 }: WorldSceneSnapshot,
        now = performance.now()
    ): void {
        this.farmViews.update(adventure?.farmPlots ?? [], serverTime)
        this.updateResources(adventure?.resourceNodes ?? [])
        this.updateItems(items)
        this.updateChests(
            chests.filter((chest) => !isStorageKind(chest.kind) && chest.kind !== 'corpse'),
            characters,
            now
        )
    }

    public clear(): void {
        this.update({ items: [], chests: [] })
    }

    public cartPosition(id: string): Vector2 | undefined {
        const bundle = this.chestActors.get(id)
        if (bundle?.kind !== 'cart') return undefined
        const { x, y } = bundle.actor.pos
        return { x, y }
    }

    public repositionCarts(now = performance.now()): void {
        for (const { actor, tow } of this.chestActors.values()) {
            if (!tow) continue
            const position = renderedTowPosition(tow, now, this.characterPosition)
            if (!position) continue
            actor.pos = vec(position.x, position.y)
            actor.z = position.y
        }
    }

    public resetCartMotion(): void {
        for (const bundle of this.chestActors.values()) bundle.tow = undefined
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
            wood: '#825138',
            grain: '#e8c26c',
            scrap: '#9aadb9',
            iron_ore: '#ad6d51',
            stone: '#9b9a92',
            sapling: '#6caa53',
            brushwood: '#9c774e',
        }
        for (const node of active) {
            const { kind } = node
            const isPlant = kind === 'herbs' || kind === 'fiber'
            const resource = this.resources.get(node.id)
            if (resource) {
                if (isPlant) {
                    const frame = plantFrameFor(kind, node.herbKind)
                    if (frame !== resource.plantFrame) {
                        resource.actor.graphics.use(plantSprite(this.images.plantImage, frame))
                        resource.plantFrame = frame
                    }
                } else if (localeChanged && resource.label) {
                    resource.label.text = tGame(`game.canvas.${kind}`)
                }
                continue
            }
            const actor = new Actor({
                pos: vec(node.position.x, node.position.y),
                z: node.position.y,
            })
            const bundle: ResourceBundle = { actor }
            if (isPlant) {
                const frame = plantFrameFor(kind, node.herbKind)
                actor.graphics.use(plantSprite(this.images.plantImage, frame))
                bundle.plantFrame = frame
            } else {
                actor.graphics.use(
                    new Rectangle({ width: 9, height: 7, color: Color.fromHex(colors[kind]) })
                )
                bundle.label = new Label({
                    text: tGame(`game.canvas.${kind}`),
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

    private updateChests(
        chests: WorldChestSnapshot[],
        characters: readonly CartCarrier[],
        now: number
    ): void {
        const liveIds = new Set(chests.map((chest) => chest.id))

        for (const [id, bundle] of this.chestActors) {
            if (!liveIds.has(id)) {
                this.engine.remove(bundle.actor)
                this.chestActors.delete(id)
            }
        }

        for (const chest of chests) {
            const bundle = this.getChestBundle(chest)
            if (chest.kind === 'cart' && chest.carrierId) {
                const carrier = characters.find(({ id }) => id === chest.carrierId)
                bundle.tow = observeCartTow(
                    bundle.tow,
                    chest.position,
                    chest.carrierId,
                    carrier,
                    now
                )
            } else {
                bundle.tow = undefined
                bundle.actor.pos = vec(chest.position.x, chest.position.y)
                bundle.actor.z = chest.position.y
            }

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
            pos: vec(chest.position.x, chest.position.y),
            width: cart ? 24 : 16,
            z: chest.position.y,
        })
        this.applyContainerGraphic(actor, chest)
        const bundle = { actor, kind: chest.kind, state: chest.state, facing: chest.facing }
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

function plantSprite(image: ImageSource, frame: number): Sprite {
    return new Sprite({ image, sourceView: plantFrameSource(frame) })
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
