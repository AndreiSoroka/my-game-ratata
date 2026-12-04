import { CENTER_LOCATION_ID, type Vector2, WORLD_SOUND_RADII } from '@my-game-ratata/contracts'
import type { Sound } from 'excalibur'

import type { GameAudio } from '../../src/game/runtime/gameAudio'

export function checkEquipmentSounds(
    audio: GameAudio,
    sounds: { cloth: Sound; metal: Sound },
    listener: { id: string; position: Vector2 },
    serverTime: number
) {
    function phase(effect: 'equip_cloth' | 'equip_metal', id: string, distance: number) {
        audio.playEventSound(
            {
                kind: 'equipment_change',
                phase: 'started',
                actorId: listener.id,
                actionId: effect === 'equip_cloth' ? 'boots-swap' : 'weapon-equip',
                audioCue: {
                    id,
                    effect,
                    locationId: CENTER_LOCATION_ID,
                    position: { x: listener.position.x + distance, y: listener.position.y },
                },
            },
            serverTime
        )
    }

    phase('equip_cloth', 'remove-boots', 0)
    phase('equip_cloth', 'remove-boots', 0)
    const cloth = playback(sounds.cloth)
    phase('equip_cloth', 'equip-boots', 0)
    const secondCloth = playback(sounds.cloth)
    phase('equip_metal', 'equip-weapon', WORLD_SOUND_RADII.equip_metal / 2)
    const metal = playback(sounds.metal)
    audio.playEventSound(
        {
            kind: 'item_equip',
            phase: 'completed',
            actorId: listener.id,
            actionId: 'boots-swap',
            itemId: 'boots',
        },
        serverTime
    )
    return {
        cloth,
        secondCloth,
        metal,
        afterCompletion: sounds.cloth.playingCount() + sounds.metal.playingCount(),
    }
}

function playback(sound: Sound) {
    const result = {
        path: sound.path,
        volumes: sound.instances.map((track) => track.volume),
        tracks: sound.playingCount(),
    }
    sound.stop()
    return result
}
