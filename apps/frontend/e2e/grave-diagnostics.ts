import { writeFile } from 'node:fs/promises'

import {
    type CharacterSnapshot,
    type GameEventPayload,
    type ResourceSnapshot,
    type ServerMessage,
} from '@my-game-ratata/contracts'
import type { Page, TestInfo } from '@playwright/test'

import { RuntimeSnapshotStream } from '../src/game/runtime/runtimeSnapshotStream'

/** Observe payment at channel start instead of after regeneration during the ritual. */
export function capturePrayerManaAtStart(page: Page): ResourceSnapshot[] {
    const mana: ResourceSnapshot[] = []
    let playerId: string | undefined
    let startedAt: number | undefined
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        const stream = new RuntimeSnapshotStream()
        socket.on('framereceived', (frame) => {
            if (typeof frame.payload !== 'string') return
            const message = JSON.parse(frame.payload) as ServerMessage
            if (message.type === 'world_init') {
                playerId = message.playerId
                stream.initialize(message)
                return
            }
            if (message.type !== 'snapshot' && message.type !== 'snapshot_delta') return
            const receipt = stream.receive(message)
            if (receipt.kind !== 'applied') return
            const player = receipt.snapshot.characters.find((actor) => actor.id === playerId)
            const castStartedAt = purificationStart(player)
            if (player && castStartedAt !== undefined && castStartedAt !== startedAt) {
                startedAt = castStartedAt
                mana.push(player.resources.mana)
            }
        })
    })
    return mana
}

function purificationStart(player: CharacterSnapshot | undefined): number | undefined {
    const cast = player?.abilities?.casting
    return cast?.abilityId === 'pray' && cast.mode === 'purify_grave' ? cast.startedAt : undefined
}

export function capturePurificationTargets(page: Page): string[] {
    const targets: string[] = []
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        let playerId: string | undefined
        socket.on('framereceived', (frame) => {
            if (typeof frame.payload !== 'string') return
            const message = JSON.parse(frame.payload) as ServerMessage
            if (message.type === 'world_init') playerId = message.playerId
            if (
                message.type === 'event' &&
                message.event.actorId === playerId &&
                message.event.kind === 'cast' &&
                message.event.abilityId === 'pray' &&
                message.event.phase === 'started' &&
                message.event.target?.kind === 'grave'
            )
                targets.push(message.event.target.id)
        })
    })
    return targets
}

export function captureWorldDamage(page: Page): GameEventPayload[] {
    const events: GameEventPayload[] = []
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        socket.on('framereceived', (frame) => {
            if (typeof frame.payload !== 'string') return
            const message = JSON.parse(frame.payload) as ServerMessage
            if (message.type === 'event' && message.event.kind === 'world_damage')
                events.push(message.event)
        })
    })
    return events
}

export async function attachBrowserDiagnostics(
    info: TestInfo,
    error: unknown,
    events: string[]
): Promise<void> {
    await info.attach('browser-diagnostics', {
        contentType: 'application/json',
        body: JSON.stringify({ error: String(error), events }),
    })
}

export function captureBrowserDiagnostics(pages: Page[]): string[] {
    const events: string[] = []
    pages.forEach((page, index) => {
        const record = (message: string) => {
            if (events.length < 200) events.push(`page ${index}: ${message}`)
        }
        page.on('console', (message) => record(`${message.type()}: ${message.text()}`))
        page.on('pageerror', (error) => record(`pageerror: ${String(error)}`))
        page.on('framenavigated', (frame) => {
            if (frame === page.mainFrame()) record(`navigation: ${frame.url()}`)
        })
    })
    return events
}

export async function attachCombatFailure(pages: Page[], info: TestInfo): Promise<void> {
    const party = await Promise.all(
        pages.map((page) =>
            page
                .evaluate(() => {
                    const state = window.__ratataTest!.getState()
                    const player = state.player
                    return {
                        connected: state.connected,
                        notice: state.notice,
                        prompt: document.querySelector('.nearby-prompt')?.textContent,
                        dialogs: Array.from(
                            document.querySelectorAll('[role="dialog"], [role="menu"]')
                        ).map((node) => node.getAttribute('aria-label')),
                        tick: state.snapshot?.tick,
                        locationId: state.location?.id,
                        player: player && {
                            id: player.id,
                            alive: player.alive,
                            health: player.health,
                            position: player.position,
                            control: player.control,
                            cooldowns: player.cooldowns,
                        },
                        threats: state.snapshot?.characters
                            .filter((actor) => actor.relationship === 'hostile')
                            .map((actor) => ({
                                id: actor.id,
                                alive: actor.alive,
                                health: actor.health,
                                position: actor.position,
                            })),
                        graves: state.snapshot?.graves,
                    }
                })
                .catch((error: unknown) => ({
                    observationError: String(error),
                    url: page.url(),
                }))
        )
    )
    const path = info.outputPath('grave-combat-failure.json')
    await writeFile(path, JSON.stringify(party, null, 2), 'utf8')
    await info.attach('grave-combat-failure', { contentType: 'application/json', path })
}
