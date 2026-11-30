import type {
    ClientMessage,
    GameEventPayload,
    WorldCombatTarget,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { cancelCharacterControl } from './characterControl'
import { enqueueCharacterRoute } from './characterRoute'
import { isChestCommand } from './chestCommands'
import { cancelSniperAim, cancelSniperAimForMovement } from './combatArchery'
import { cancelBasicMeleeWindup } from './combatInterruption'
import { canWalkDuringPrayer } from './combatMovement'
import { cancelMagicChannel, cancelMagicForMovement } from './magicState'
import type { NavigationService } from './navigation'
import { cancelPrayerCast, cancelPrayerForMovement } from './prayerCancellation'
import { faceNearestTarget } from './queries'
import { broadcastChat, type RoomSocket } from './roomMessaging'
import { routeCommandFeedback } from './routeCommandFeedback'
import { hasMovementAxis } from './stopCorrection'
import type { WorldInventory } from './worldInventory'

interface PlayerMessageContext {
    characters: Map<string, GameCharacter>
    connections: Map<RoomSocket, string | undefined>
    message: ClientMessage
    navigation: NavigationService
    player: GameCharacter
    onRouteStart?: () => void
    requestAttack: (
        actor: GameCharacter,
        targetId?: string,
        target?: WorldCombatTarget
    ) => void
    sendEvents: (events: GameEventPayload[]) => void
    now?: number
    worldInventory: WorldInventory
}

export function applyPlayerMessage(context: PlayerMessageContext): void {
    const { message, player } = context
    const now = context.now ?? Date.now()

    if (message.type === 'move_input') {
        applyMovementInput(context, message, now)
        return
    }

    if (message.type === 'move_to') {
        applyRouteMessage(context, message, now)
        return
    }

    if (message.type === 'attack') {
        cancelCharacterControl(player)
        if (message.targetId === undefined && message.target === undefined) {
            faceNearestTarget(
                player,
                context.characters.values(),
                48,
                context.navigation,
                now
            )
        }
        context.requestAttack(player, message.targetId, message.target)
        return
    }

    if (isChestCommand(message)) {
        context.sendEvents(
            context.worldInventory.containers.handle(player, message, now)
        )
        return
    }

    if (message.type === 'pickup_item') {
        context.sendEvents(
            context.worldInventory.pickupItem(player, message.worldItemId, now)
        )
        return
    }

    if (message.type === 'inventory_action') {
        context.sendEvents(
            context.worldInventory.applyInventoryAction(
                player,
                message.action,
                message.itemInstanceId,
                now
            )
        )
        return
    }

    if (message.type === 'equipment_action') {
        context.sendEvents(
            context.worldInventory.unequip(player, message.slot, now)
        )
        return
    }

    if (message.type === 'chat') {
        broadcastChat(
            context.connections,
            context.characters,
            player,
            message.text,
            context.navigation,
            now
        )
    }
}

function applyRouteMessage(
    context: PlayerMessageContext,
    message: Extract<ClientMessage, { type: 'move_to' }>,
    now: number
): void {
    const { player, navigation, sendEvents } = context
    const events: GameEventPayload[] = []
    const result = enqueueCharacterRoute(
        player,
        message.target,
        message.append ?? false,
        navigation,
        now,
        () => {
            context.onRouteStart?.()
            cancelCharacterControl(player)
        }
    )
    if (result.accepted) {
        cancelBasicMeleeWindup(player, now)
        if (!canWalkDuringPrayer(player)) {
            events.push(...cancelPrayerCast(player, now))
        }
        events.push(
            ...cancelMagicChannel(player, now),
            ...cancelSniperAim(player, now)
        )
    }
    events.push(...routeCommandFeedback(player, result))
    if (events.length > 0) {
        sendEvents(events)
    }
}

function applyMovementInput(
    context: PlayerMessageContext,
    message: Extract<ClientMessage, { type: 'move_input' }>,
    now: number
): void {
    const { player } = context
    context.sendEvents([
        ...cancelPrayerForMovement(player, message.axis, now),
        ...cancelMagicForMovement(player, message.axis, now),
        ...cancelSniperAimForMovement(player, message.axis, now),
    ])
    if (hasMovementAxis(message.axis)) {
        cancelBasicMeleeWindup(player, now)
        cancelCharacterControl(player)
    }
    player.setMoveInput(message.axis, context.now)
}
