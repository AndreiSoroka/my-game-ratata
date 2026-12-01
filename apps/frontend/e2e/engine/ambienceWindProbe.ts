import type { AmbienceProbe } from './ambienceProbe'
import { stepUntil, waitForEngine } from './engineSupport'

export const caveEntranceTerrain = {
    width: 80,
    height: 80,
    water: new Uint8Array(),
    fortifications: [],
    caveEntrances: [
        { x: 64, y: 80 },
        { x: 128, y: 80 },
    ],
}

export async function checkForest(probe: AmbienceProbe) {
    const startsBeforeForest = probe.gains.size
    const cues = () => Array.from(probe.gains.keys()).slice(startsBeforeForest)
    probe.observe({ wooded: true, portal: false })
    probe.advance(4_999)
    const beforeDelay = cues().length
    probe.advance(1)
    const first = cues()[0]
    if (!first) throw new Error('Forest cue did not start')
    probe.advance(40_000)
    const duringFirstCue = cues().length
    await stepUntil(first.done, probe.run.clock)
    probe.advance()
    probe.advance(15_999)
    const beforeCooldown = cues().length
    probe.advance(1)
    const afterCooldown = cues().length
    probe.observe({ portal: false })
    return {
        beforeDelay,
        duringFirstCue,
        beforeCooldown,
        afterCooldown,
        stoppedOnLeavingForest: cues().every((track) => track.isStopped),
    }
}

export async function checkWind(probe: AmbienceProbe) {
    const sound = probe.sounds.get('forest-wind.mp3')
    if (!sound?.data) throw new Error('Wind clip did not decode')
    const buffer = sound.data
    probe.setCueRandom(0.8)
    probe.observe({ wooded: true, portal: false })
    probe.advance(9000)
    const [track] = sound.instances
    const gain = track && probe.gains.get(track)
    if (!track || !gain) throw new Error('Forest gust did not start')
    const starts = probe.gains.size

    probe.observe({ portal: false })
    await waitForEngine(probe.run, () => gain.value < 0.3)
    const fadedGain = gain.value
    probe.advance(200)
    probe.setCueRandom(0)
    probe.observe({ wooded: true, portal: false })
    probe.advance(199)
    const heldSlot = track.isPlaying && probe.gains.size === starts
    probe.advance(1)
    const stoppedAtDeadline = track.isStopped
    probe.advance(4999)
    const startsBeforeNextCue = probe.gains.size - starts
    probe.advance(1)

    const middle = soundRms(buffer, 2.5, 3.5)
    return {
        duration: buffer.duration,
        volume: sound.volume,
        attackRatio: soundRms(buffer, 0, 0.2) / middle,
        releaseRatio: soundRms(buffer, 5.8, 6) / middle,
        fadedGain,
        heldSlot,
        stoppedAtDeadline,
        startsBeforeNextCue,
        nextCue: probe.gains.size - starts,
    }
}

export async function checkCaveEntranceWind(probe: AmbienceProbe) {
    const sound = probe.sounds.get('forest-wind.mp3')
    if (!sound) throw new Error('Wind clip did not decode')
    probe.setMap(false, caveEntranceTerrain)
    const before = probe.gains.size
    probe.observe({ portal: false, x: 0 })
    const outsideRange = probe.gains.size - before

    probe.observe({ portal: false, x: 16 })
    const track = sound.instances.find(({ isPlaying }) => isPlaying)
    const gain = track && probe.gains.get(track)
    if (!track || !gain) throw new Error('Cave entrance wind did not start')
    await waitForEngine(probe.run, () => gain.value > 0.063)
    const farGain = gain.value * sound.volume
    probe.observe({ portal: false, x: 128 })
    await waitForEngine(probe.run, () => gain.value > 0.58)
    const nearGain = gain.value * sound.volume

    probe.observe({ portal: false, x: 192 })
    await waitForEngine(probe.run, () => gain.value < 0.12)
    probe.advance(399)
    const heldDuringFade = track.isPlaying
    probe.advance(1)

    return {
        outsideRange,
        started: probe.gains.size - before,
        loop: track.loop,
        farGain,
        nearGain,
        heldDuringFade,
        stopped: track.isStopped,
    }
}

export async function checkDungeonDraft(probe: AmbienceProbe) {
    probe.setMap(true)
    const before = probe.gains.size
    const underground = { wooded: true, portal: false }
    probe.observe(underground)
    await waitForEngine(probe.run, () => probe.sounds.has('cave-draft.mp3'))
    const sound = probe.sounds.get('cave-draft.mp3')!
    probe.advance(15_000)
    const beforeWalking = probe.gains.size - before

    probe.observe({ ...underground, dungeonDraft: true, dungeonDraftLevel: 0.082 })
    const track = sound.instances.find(({ isPlaying }) => isPlaying)
    const gain = track && probe.gains.get(track)
    if (!track || !gain) throw new Error('Dungeon draft did not start')
    const attackGain = gain.value
    await waitForEngine(probe.run, () => gain.value > 0.045)
    const thirdTileGain = gain.value * sound.volume
    probe.observe({ ...underground, dungeonDraft: true, dungeonDraftLevel: 0.32 })
    await waitForEngine(probe.run, () => gain.value > 0.18)
    const distantGain = gain.value * sound.volume
    probe.observe({ ...underground, dungeonDraft: true, dungeonDraftLevel: 1 })
    await waitForEngine(probe.run, () => gain.value > 0.58)
    const audibleGain = gain.value * sound.volume
    probe.observe(underground)
    await waitForEngine(probe.run, () => gain.value < 0.12)
    const fadedGain = gain.value
    probe.advance(399)
    const heldDuringFade = track.isPlaying
    probe.advance(1)

    const rms = soundRms(sound.data, 0, sound.data.duration)
    return {
        beforeWalking,
        started: probe.gains.size - before,
        loop: track.loop,
        pitch: track.pitch,
        duration: sound.data.duration,
        channels: sound.data.numberOfChannels,
        attackGain,
        thirdTileGain,
        thirdTileRms: rms * thirdTileGain,
        distantGain,
        audibleGain,
        audibleRms: rms * audibleGain,
        fadedGain,
        heldDuringFade,
        stopped: track.isStopped,
    }
}

function soundRms(buffer: AudioBuffer, from: number, to: number): number {
    const samples = buffer.getChannelData(0)
    const start = Math.round(buffer.sampleRate * from)
    const end = Math.min(samples.length, Math.round(buffer.sampleRate * to))
    let energy = 0
    for (let index = start; index < end; index++) energy += samples[index]! ** 2
    return Math.sqrt(energy / (end - start))
}
