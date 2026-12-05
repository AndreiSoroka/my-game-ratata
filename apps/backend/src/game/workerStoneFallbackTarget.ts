import {
    type AdventureResourceNode,
    getWorldLocationDefinition,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { GameRoom } from './room'
import { sourceCost } from './workerNavigation'
import { isFallbackStone } from './workerRequestWork'

export class WorkerStoneFallbackTarget {
    private selected: AdventureResourceNode | undefined
    private readonly unreachable = new Map<string, number>()
    private dangerBlocked = false

    public get id(): string | undefined {
        return this.selected?.id
    }

    public setDangerBlocked(blocked: boolean): void {
        this.dangerBlocked = blocked
    }

    public skipUnreachable(stoneId: string, now: number): void {
        this.unreachable.set(stoneId, now + 30_000)
        this.selected = undefined
        this.dangerBlocked = false
    }

    public find(
        clerk: GameCharacter,
        room: GameRoom,
        now: number
    ): AdventureResourceNode | undefined {
        if (!this.dangerBlocked && this.recheckRoutes(now)) {
            this.selected = undefined
        }
        const service = room.adventureForWorkers()
        this.selected ??= service.selectResourceSnapshot(
            (node) =>
                isFallbackStone(node) &&
                getWorldLocationDefinition(node.locationId) !== undefined &&
                !this.unreachable.has(node.id)
                    ? sourceCost(clerk, node)
                    : Infinity,
            (first, second) => first.id.localeCompare(second.id)
        )
        if (this.selected === undefined) {
            return undefined
        }
        const stone = service.resourceSnapshot(
            this.selected.locationId,
            this.selected.id
        )[0]
        if (isFallbackStone(stone)) {
            return stone
        }
        this.selected = undefined
        this.dangerBlocked = false
        return undefined
    }

    private recheckRoutes(now: number): boolean {
        let changed = false
        for (const [id, retryAt] of this.unreachable) {
            if (retryAt <= now) {
                this.unreachable.delete(id)
                changed = true
            }
        }
        return changed
    }
}
