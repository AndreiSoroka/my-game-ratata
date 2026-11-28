import { CENTER_LOCATION_ID } from '@my-game-ratata/contracts'

import type { GameCharacter } from '../game/character'
import { snapshotControl } from '../game/characterControl'
import { distance } from '../game/math'
import type { GameRoom } from '../game/room'
import type { NpcCartTask } from './cartTask'
import type { NpcAiRole } from './types'

export function followWithCart(
    room: GameRoom,
    actor: GameCharacter,
    requester: GameCharacter,
    task: NpcCartTask,
    now: number,
    role: NpcAiRole
): string | undefined {
    if (
        role === 'city_coordinator' &&
        requester.locationId !== CENTER_LOCATION_ID
    ) {
        return 'Я остаюсь в городе. Тележка оставлена на месте.'
    }
    if (task.destination === undefined) {
        if (
            !room.requestControl(
                actor,
                { type: 'follow', targetId: requester.id },
                now
            )
        ) {
            return 'Я больше не вижу, за кем ехать.'
        }
        task.destination = { ...requester.position }
    }
    const control = snapshotControl(actor)
    if (control.mode !== 'follow' || control.targetId !== requester.id) {
        return 'Я потерял просителя из виду. Тележка оставлена на месте.'
    }
    if (
        requester.locationId === actor.locationId &&
        distance(requester.position, actor.position) <= 48
    ) {
        task.lastProgressAt = now
    }
    return now - task.lastProgressAt >= 12_000
        ? 'За просителем не проехать. Тележка оставлена на месте.'
        : undefined
}
