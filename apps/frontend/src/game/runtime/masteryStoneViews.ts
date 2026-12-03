import type { Vector2, WorldObjectSnapshot } from '@my-game-ratata/contracts'
import { Actor, CollisionType, Color, type Engine, Rectangle, vec } from 'excalibur'

export class MasteryStoneViews {
    private readonly actors = new Map<string, Actor>()

    public constructor(private readonly engine: Engine) {}

    public update(
        objects: readonly WorldObjectSnapshot[],
        visible: (position: Vector2) => boolean
    ): void {
        const present = new Set<string>()
        for (const { id, masteryStone, position, bounds } of objects) {
            if (!masteryStone) continue
            present.add(id)
            let actor = this.actors.get(id)
            if (!actor) {
                const { width, height } = bounds
                actor = new Actor({
                    pos: vec(position.x, position.y),
                    z: bounds.y + height,
                    width,
                    height,
                    collisionType: CollisionType.PreventCollision,
                })
                actor.graphics.use(
                    new Rectangle({
                        width,
                        height,
                        color: Color.fromHex(masteryStone.color),
                        strokeColor: Color.fromHex('#243022'),
                    })
                )
                this.engine.add(actor)
                this.actors.set(id, actor)
            }
            actor.graphics.isVisible = visible(position)
        }
        for (const [id, actor] of this.actors) {
            if (present.has(id)) continue
            actor.kill()
            this.actors.delete(id)
        }
    }

    public clear(): void {
        for (const actor of this.actors.values()) actor.kill()
        this.actors.clear()
    }
}
