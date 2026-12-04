import {
    authoredPhrase,
    type GameEventPayload,
    localizedTextPair,
    type Vector2,
    worldLocationEnglishName,
} from '@my-game-ratata/contracts'

import { resolveCharacterDamage } from './abilityDamage'
import type { GameCharacter } from './character'
import { resolveRespawnDelayMs } from './characterDamage'
import { clearCombatTransient } from './combatState'
import { interruptEquipmentChange } from './equipmentChange'
import { markPositionDiscontinuity } from './positionDiscontinuity'
import { parkCart } from './worldCart'
import type { TravelNotice } from './worldLocations'
import type { LocationState } from './worldLocationState'
import { stopForPassage } from './worldPassages'
import { withWorldSound } from './worldSound'

export function resolveDungeonFall(
    actor: GameCharacter,
    amount: number,
    now: number,
    transfer: () => void
): GameEventPayload[] {
    parkCart(actor)
    stopForPassage(actor)
    transfer()
    const sound: GameEventPayload = withWorldSound(
        { kind: 'dungeon_fall', actorId: actor.id, audienceIds: [actor.id] },
        'dungeonFall',
        actor.locationId,
        actor.position,
        { personalFor: actor.id }
    )
    const damage = resolveCharacterDamage({
        actor,
        target: actor,
        amount,
        damageKind: 'physical',
        now,
        respawnDelayMs: resolveRespawnDelayMs(actor),
    })
    return [sound, ...damage.events]
}

export function transferCharacter(
    character: GameCharacter,
    next: LocationState,
    position: Vector2,
    now: number
): TravelNotice {
    interruptEquipmentChange(character, now)
    markPositionDiscontinuity(character)
    character.clearPendingAttackHit()
    character.position = { ...position }
    character.locationId = next.description.id
    character.clearPath()
    clearCombatTransient(character, now)
    character.attackZones = []
    character.attackZoneUntil = 0
    character.velocity = { x: 0, y: 0 }
    const { dungeonId, floor, floorCount, id, name, nameMessage } =
        next.description
    const english = worldLocationEnglishName(dungeonId ?? id, name)
    const labels = {
        location: nameMessage ?? localizedTextPair(name, english),
    }
    return floor === undefined || floorCount === undefined
        ? authoredPhrase('world.locationArrival', undefined, labels)
        : authoredPhrase(
              'world.dungeonFloorArrival',
              { floor, floorCount },
              labels
          )
}
