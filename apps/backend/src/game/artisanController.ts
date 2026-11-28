import type { AdventureRecipeId } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { CharacterController } from './controllers'
import type { GameRoom } from './room'
import { canPerformSkillAction } from './skillProgression'
import { advanceSmithFurnace } from './smithFurnaceWork'
import { approach } from './workerNavigation'
export class ArtisanController implements CharacterController {
    private nextAt = 0
    private recipeId: AdventureRecipeId | undefined
    private crafted = false
    private headingToFurnace = false
    public update(actor: GameCharacter, room: GameRoom, now: number): void {
        const { economy, furnace } = room.adventureForWorkers()
        economy.reconcileWorkOrder(actor)
        if (this.recipeId !== undefined && !economy.hasWorkOrder(actor.id)) {
            this.recipeId = undefined
            this.crafted = false
        }
        if (
            !canPerformSkillAction(actor, now) ||
            now < this.nextAt ||
            furnace.attendingAsSmith(actor)
        ) {
            return
        }
        this.nextAt = now + 2000
        if (this.headingToFurnace && this.smelting(actor, room, now)) {
            return
        }
        if (
            !approach(
                actor,
                room,
                actor.spawnLocationId,
                actor.spawnPosition,
                8
            )
        ) {
            return
        }
        if (this.recipeId === undefined) {
            this.recipeId = economy.startNextWork(actor, now)
            if (this.recipeId === undefined) {
                this.smelting(actor, room, now)
                return
            }
            this.crafted = false
        }
        this.executeOrder(actor, room, this.recipeId, now)
    }

    private executeOrder(
        actor: GameCharacter,
        room: GameRoom,
        recipeId: AdventureRecipeId,
        now: number
    ): void {
        if (!this.crafted) {
            const result = room.requestAdventure(
                actor,
                { type: 'craft', recipeId },
                now
            )
            room.publishEvents(result.events)
            this.crafted = result.accepted
        }
        if (
            this.crafted &&
            room.adventureForWorkers().economy.completeWorkOrder(actor, now)
        ) {
            this.recipeId = undefined
            this.crafted = false
            this.nextAt = now + 30_000
        }
    }

    private smelting(
        actor: GameCharacter,
        room: GameRoom,
        now: number
    ): boolean {
        const result = advanceSmithFurnace(actor, room, now)
        this.headingToFurnace = result === 'approach'
        return result !== 'unavailable'
    }
}
