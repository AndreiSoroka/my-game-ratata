import type { GameEventPayload } from '@my-game-ratata/contracts'

import { tGame, tLocalized } from '@/shared/lib/i18n'

import type { RatataGameOptions } from './runtimeOptions'
import { isFloatingNotice, isGatherStrikeEvent, isNoticeForPlayer } from './runtimeQueries'

export function isLocalDeath(event: GameEventPayload, playerId: string | undefined): boolean {
    return (
        playerId !== undefined &&
        ((event.kind === 'death' && event.targetId === playerId) ||
            (event.kind === 'permadeath' && event.actorId === playerId))
    )
}

export function shouldPresentWorldEvent(
    event: GameEventPayload,
    playerId: string | undefined,
    locationId: string | undefined
): boolean {
    return (
        !isGatherStrikeEvent(event) ||
        (playerId !== undefined &&
            locationId !== undefined &&
            event.actorId === playerId &&
            event.locationId === locationId)
    )
}

export function gatherStrikeCaption(event: GameEventPayload): string {
    if (event.stoneMine?.empty) return tGame('game.canvas.barrenRock')
    if (event.amount === 1) return '+1'
    return event.kind === 'tree_chop'
        ? tGame('game.canvas.treeNotched')
        : tGame('game.canvas.stoneChipped')
}

export function runtimeEventFeedback(
    event: GameEventPayload,
    playerId: string | undefined,
    options: Pick<RatataGameOptions, 'onNotice' | 'onDefeat'>,
    releaseInputs: () => void
): void {
    const notice = noticeForEvent(event, playerId)
    if (notice !== undefined) options.onNotice?.(notice)
    if (event.kind === 'permadeath' && event.actorId === playerId) {
        releaseInputs()
        options.onDefeat?.()
    }
}

function noticeForEvent(
    event: GameEventPayload,
    playerId: string | undefined
): string | (() => string) | undefined {
    if (isNoticeForPlayer(event, playerId) && !isFloatingNotice(event)) {
        const { textMessage, text } = event
        return textMessage ? () => tLocalized(textMessage, text) : text
    }
    if (
        playerId !== undefined &&
        event.actorId === playerId &&
        event.kind === 'attack' &&
        event.abilityId === 'shot' &&
        event.phase === 'interrupted'
    )
        return () => tGame('game.world.quickShotInterrupted')
    return undefined
}
