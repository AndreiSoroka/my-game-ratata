import {
    type AdventureClientMessage,
    type ScenarioStep,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { countInventoryItem, createItemInstance } from '../src/game/inventory'
import type { GameRoom } from '../src/game/room'
import { createScenarioRun } from '../src/game/scenarioState'
import { gatherScenario } from '../src/game/scenarioWork'
import { forestAutoActionFixture } from './forestAutoActionFixture'
import { definition } from './scenarioTestHelpers'

function miner(remaining = 1) {
    const f = forestAutoActionFixture(remaining, 'stone')
    const step: Extract<ScenarioStep, { kind: 'gather' }> = {
        id: 'mine',
        kind: 'gather',
        resource: 'stone',
        amount: 'depleted',
    }
    const room = {
        ...f.world,
        scenarioEnvironment: () => ({ chests: [], items: [] }),
        requestAdventure: (
            actor: GameCharacter,
            command: AdventureClientMessage,
            now: number
        ) => f.service.handleResult(actor, command, [], f.navigation, now),
    } as unknown as GameRoom
    const existing = createItemInstance('stone')
    f.actor.inventory.push(existing)
    const run = createScenarioRun(f.actor, f.actor.id, definition([step]), 0)
    const tick = (now: number) => gatherScenario(f.actor, run, room, step, now)
    return { ...f, run, tick, room, existing }
}

it('pins a deposit through low energy and counts only the final strike as scenario loot', () => {
    const f = miner()
    f.actor.energy = 0
    expect(f.tick(0).state).toBe('waiting')
    expect(f.run.step.targetId).toBe('selected')
    expect(f.run.step.progress).toBe(0)
    f.actor.energy = 100
    for (const now of [2000, 4000, 6000]) {
        expect(f.tick(now).state).toBe('progress')
        expect(f.run.step.progress).toBe(0)
        expect(f.read()?.remaining).toBe(1)
    }
    expect(f.tick(7999).state).toBe('waiting')
    expect(f.tick(8000).state).toBe('done')
    expect(f.read()?.phase).toBe('depleted')
    expect(f.run.step.progress).toBe(1)
    expect(countInventoryItem(f.actor.inventory, 'stone')).toBe(2)
    expect(f.run.ledger.quantity(f.existing)).toBe(0)
    expect(
        f.actor.inventory.map((item) => f.run.ledger.quantity(item))
    ).toEqual([0, 1])
})

it('ends when a competing miner depletes the exact observed deposit without making ledger entries', () => {
    const f = miner()
    f.actor.energy = 0
    const position = { ...f.actor.position }
    const locationId = f.actor.locationId
    expect(f.tick(0).state).toBe('waiting')
    const competitor = new GameCharacter({
        id: 'competitor',
        nickname: 'Competitor',
        archetype: 'human',
        controllerKind: 'network_player',
        spawnPosition: position,
        locationId,
    })
    competitor.equipment.weapon = createItemInstance('pickaxe')
    for (const now of [0, 2000, 4000, 6000]) {
        expect(
            f.room.requestAdventure(
                competitor,
                { type: 'gather', nodeId: 'selected' },
                now
            ).accepted
        ).toBe(true)
    }
    expect(f.read()?.phase).toBe('depleted')
    f.actor.locationId = 'map-2-3'
    expect(f.tick(6001).state).toBe('blocked')
    f.actor.locationId = locationId
    f.actor.position = { x: 520, y: 520 }
    expect(f.tick(6002).state).toBe('blocked')
    expect(f.run.step.targetId).toBe('selected')
    f.actor.position = position
    expect(f.tick(6003).state).toBe('done')
    expect(f.run.step.progress).toBe(0)
    expect(countInventoryItem(f.actor.inventory, 'stone')).toBe(1)
    expect(f.run.ledger.quantity(f.existing)).toBe(0)
})
