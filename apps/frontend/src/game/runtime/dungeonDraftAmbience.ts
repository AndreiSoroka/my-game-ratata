import type { SoundTrack } from 'excalibur'

import type { WorldAmbienceSounds } from './worldAmbienceSounds'

const draftFadeMs = 400
const snapshotGraceMs = 500
type CaveAmbience = 'wind' | 'caveWind' | 'rubble'

/** One wind loop driven by the listener's most recent cave observation. */
export class DungeonDraftAmbience {
    private audibleUntil: number | undefined
    private gain = 0
    private track: SoundTrack | undefined
    private stopAt: number | undefined
    private startFailed = false
    private sound: CaveAmbience = 'wind'

    public constructor(private readonly sounds: WorldAmbienceSounds) {}

    public get hasWork(): boolean {
        return this.audibleUntil !== undefined || this.track !== undefined
    }

    public observe(gain: number, now: number, sound: CaveAmbience = 'wind'): void {
        if (gain > 0 && this.sound !== sound) {
            this.stopPlayback()
            this.sound = sound
        }
        this.gain = gain
        this.audibleUntil = gain > 0 ? now + snapshotGraceMs : undefined
    }

    public update(now: number): void {
        if (this.audibleUntil === undefined || now >= this.audibleUntil) {
            this.audibleUntil = undefined
            this.startFailed = false
            this.fade(now)
            return
        }

        this.stopAt = undefined
        if (this.track?.isStopped) this.track = undefined
        this.track ??= this.start()
        // Excalibur ramps the live track gain over the playing source.
        if (this.track && this.track.volume !== this.gain) this.track.volume = this.gain
    }

    public clear(): void {
        this.audibleUntil = undefined
        this.stopPlayback()
    }

    public stopPlayback(): void {
        this.track?.stop()
        this.track = undefined
        this.stopAt = undefined
        this.startFailed = false
    }

    private start(): SoundTrack | undefined {
        const sound = this.sound
        this.sounds.request(sound)
        if (this.startFailed || !this.sounds.isReady(sound)) return undefined
        // Start past the recording’s leading fade and lower its pitch underground.
        const track = this.sounds.play(sound, {
            loop: true,
            position: sound === 'rubble' ? 0 : 650,
            pitch: sound === 'rubble' ? 0 : -300,
            volume: 0,
        })
        this.startFailed = track === undefined
        return track
    }

    private fade(now: number): void {
        if (!this.track) return
        if (this.stopAt === undefined) {
            this.track.volume = 0
            this.stopAt = now + draftFadeMs
        }
        if (this.track.isStopped || now >= this.stopAt) this.stopPlayback()
    }
}
