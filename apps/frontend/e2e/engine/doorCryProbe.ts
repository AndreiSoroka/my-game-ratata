import { type AmbienceProbe, createProbe, locationId } from './ambienceProbe'
import { waitForEngine } from './engineSupport'

export async function verifyDungeonDoorCry(context: AudioContext) {
    const probe = createProbe(context)
    try {
        await probe.start()
        probe.setMap(true)
        const base = {
            portal: false,
            locationFields: { floor: 3 },
            doorAudio: { dungeonDoorCry: {} },
        }
        const trigger = {
            doorId: 'fixture-door',
            approach: { x: 80, y: 80, width: 32, height: 16 },
        }
        const near = { ...base, doorAudio: { dungeonDoorCry: { trigger } } }
        probe.observe({ ...base, x: 64 })
        await waitForEngine(probe.run, () =>
            ['cave-door-scream.mp3', 'cave-door-banshee.mp3'].every((name) =>
                probe.sounds.has(name)
            )
        )
        const outsideStarts = probe.gains.size
        probe.observe({ ...base, doorAudio: {} })
        probe.observe(near)
        const beforeReentry = probe.gains.size
        probe.observe({ ...base, x: 64 })

        probe.setCueRandom(0.25)
        probe.observe(near)
        const first = probe.sounds.get('cave-door-scream.mp3')!.instances[0]!
        const firstGain = probe.gains.get(first)!
        const approachVolume = firstGain.value
        openDoor(probe, 'other-door')
        const otherDoorVolume = first.volume
        openDoor(probe, trigger.doorId)
        probe.observe({ ...base, x: 64 })
        await waitForEngine(probe.run, () => firstGain.value > 0.96)
        const openingVolume = firstGain.value
        const stillPlaying = first.isPlaying && !first.loop

        first.stop()
        probe.setCueRandom(0.75)
        probe.observe(near)
        const second = probe.sounds.get('cave-door-banshee.mp3')!.instances[0]!
        const secondVolume = probe.gains.get(second)!.value
        probe.observe(near)
        const approachStarts = probe.gains.size
        probe.observe({ ...base, doorAudio: {} })
        const stoppedWhenJoined = second.isStopped
        probe.observe(near)
        return {
            outsideStarts,
            beforeReentry,
            approachVolume,
            otherDoorVolume,
            openingVolume,
            stillPlaying,
            secondVolume,
            approachStarts,
            stoppedWhenJoined,
            startsWithoutReentry: probe.gains.size,
        }
    } finally {
        await probe.run.owner.cancel()
    }
}

function openDoor(probe: AmbienceProbe, objectId: string): void {
    probe.audio.playEventSound(
        {
            kind: 'door_interact',
            objectId,
            locationId,
            audioCue: {
                id: `open-${objectId}`,
                effect: 'doorOpen',
                locationId,
                position: { x: 80, y: 64 },
            },
        },
        100_000
    )
    probe.advance()
}
