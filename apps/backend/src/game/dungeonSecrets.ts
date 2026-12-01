import type { DungeonRevealSnapshot, Vector2 } from '@my-game-ratata/contracts'

import type { DungeonSecretDefinition } from './dungeonSecretData'
import { createItemInstance } from './inventory'
import type { MapGrid, NavigationService } from './navigation'
import { firstSolidImpact } from './tileRay'
import type { WorldInventory } from './worldInventory'

export class DungeonSecrets {
    private opened: DungeonRevealSnapshot[] = []
    public spawnGuards?: (
        secretId: string,
        positions: readonly Vector2[]
    ) => void

    public constructor(
        private readonly definitions: readonly DungeonSecretDefinition[],
        private readonly navigation: NavigationService,
        private readonly inventory: WorldInventory
    ) {}

    public get closedWall(): DungeonSecretDefinition | undefined {
        return this.definitions[this.opened.length]
    }

    public get snapshot(): DungeonRevealSnapshot[] {
        return this.opened
    }

    public draftAt(position: Vector2): boolean {
        const wall = this.closedWall
        const { grid } = this.navigation
        if (
            wall === undefined ||
            !withinDungeonDraftRange(position, wall.position, grid) ||
            this.navigation.isSolidTile(this.navigation.worldToTile(position))
        ) {
            return false
        }
        const tile = this.navigation.worldToTile(wall.position)
        const impact = firstSolidImpact(grid, position, wall.position)
        return impact?.tile.x === tile.x && impact.tile.y === tile.y
    }

    public damage(id: string, amount: number): boolean {
        const secret = this.closedWall
        if (secret?.id !== id || !Number.isFinite(amount) || amount <= 0) {
            return false
        }
        const { cells, reward } = secret
        this.navigation.applyDungeonReveal(cells)
        this.opened = [...this.opened, { id, cells }]
        if (reward !== undefined) {
            const { x, y, items } = reward.chest
            this.inventory.containers.register({
                id: `${id}:chest`,
                position: { x, y },
                opened: false,
                contents: items.map(({ itemId, quantity }) =>
                    createItemInstance(itemId, quantity)
                ),
            })
            this.spawnGuards?.(id, reward.guards)
        }
        return true
    }
}

export function withinDungeonDraftRange(
    listener: Vector2,
    source: Vector2,
    { tileWidth, tileHeight }: Pick<MapGrid, 'tileWidth' | 'tileHeight'>
): boolean {
    const fromEdgeX = Math.max(
        0,
        Math.abs(listener.x - source.x) / tileWidth - 0.5
    )
    const fromEdgeY = Math.max(
        0,
        Math.abs(listener.y - source.y) / tileHeight - 0.5
    )
    return Math.hypot(fromEdgeX, fromEdgeY) <= 2
}
