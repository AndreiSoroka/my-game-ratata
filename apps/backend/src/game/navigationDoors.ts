import type { DoorState } from '@my-game-ratata/contracts'

import type { MapGrid, TileCoordinate } from './navigation'
import { cellsInBounds } from './navigationVisibility'
import type { AuthoredDoor } from './worldObjectData'

export interface NavigationDoor extends AuthoredDoor {
    state: DoorState
    hasOpened: boolean
    cells: readonly number[]
}

export class NavigationDoors {
    private readonly byId = new Map<string, NavigationDoor>()
    private readonly byCell = new Map<number, NavigationDoor>()
    private readonly closed = new Set<number>()

    public constructor(private readonly grid: MapGrid) {
        for (const door of grid.doors ?? []) {
            this.register(door)
        }
    }

    public get(id: string): Readonly<NavigationDoor> | undefined {
        return this.byId.get(id)
    }

    public at(tile: TileCoordinate): Readonly<NavigationDoor> | undefined {
        const cell = this.cell(tile)
        return cell === undefined ? undefined : this.byCell.get(cell)
    }

    public set(id: string, state: 'open' | 'closed'): boolean {
        const door = this.byId.get(id)
        if (
            door === undefined ||
            door.state === 'locked' ||
            door.state === state
        ) {
            return false
        }
        door.state = state
        if (state === 'open') {
            door.hasOpened = true
        }
        for (const cell of door.cells) {
            if (state === 'closed') {
                this.closed.add(cell)
            } else {
                this.closed.delete(cell)
            }
        }
        return true
    }

    public withCollision(solid: boolean[]): boolean[] {
        if (this.closed.size === 0) {
            return solid
        }
        const combined = solid.slice()
        for (const cell of this.closed) {
            combined[cell] = true
        }
        return combined
    }

    private register(door: AuthoredDoor): void {
        const { bounds } = door
        const { tileWidth, tileHeight } = this.grid
        const x = bounds.x / tileWidth
        const y = bounds.y / tileHeight
        const columns = bounds.width / tileWidth
        const locked = door.initialState === 'locked'
        if (
            (columns !== 1 && (columns !== 2 || locked)) ||
            bounds.height !== tileHeight ||
            !Number.isInteger(x) ||
            !Number.isInteger(y) ||
            this.byId.has(door.id)
        ) {
            throw new Error(`Invalid authored door ${door.id}`)
        }
        const cells = cellsInBounds(this.grid, bounds)
        if (
            cells.length !== columns ||
            cells.some(
                (cell) =>
                    this.byCell.has(cell) || locked !== this.grid.solid[cell]
            )
        ) {
            throw new Error(`Invalid authored door ${door.id}`)
        }
        const entry = {
            ...door,
            state: door.initialState,
            hasOpened: door.initialState === 'open',
            cells,
        }
        this.byId.set(door.id, entry)
        for (const cell of cells) {
            this.byCell.set(cell, entry)
            if (entry.state === 'closed') {
                this.closed.add(cell)
            }
        }
    }

    private cell({ x, y }: TileCoordinate): number | undefined {
        return x < 0 || x >= this.grid.width || y < 0 || y >= this.grid.height
            ? undefined
            : y * this.grid.width + x
    }
}
