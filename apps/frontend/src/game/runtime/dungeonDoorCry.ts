import type { Vector2, WorldObjectBounds, WorldSnapshot } from '@my-game-ratata/contracts'
import type { SoundTrack } from 'excalibur'

import type { WorldAmbienceSounds } from './worldAmbienceSounds'

const clips = ['caveDoorScream', 'caveDoorBanshee'] as const
const approachVolume = 0.8
const decodeGraceMs = 750

interface PendingCry {
    doorId: string
    clip: (typeof clips)[number]
    expiresAt: number
    volume: number
}

function onApproach({ x, y }: Vector2, bounds: WorldObjectBounds): boolean {
    return (
        x >= bounds.x &&
        x < bounds.x + bounds.width &&
        y >= bounds.y &&
        y < bounds.y + bounds.height
    )
}

export class DungeonDoorCry {
    private approach: WorldObjectBounds | undefined
    private previousPosition: Vector2 | undefined
    private pending: PendingCry | undefined
    private voice: { doorId: string; track: SoundTrack } | undefined

    public constructor(
        private readonly sounds: WorldAmbienceSounds,
        private readonly random: () => number
    ) {}

    public get hasWork(): boolean {
        return this.pending !== undefined || this.voice !== undefined
    }

    public prepare(): void {
        for (const clip of clips) this.sounds.request(clip)
    }

    public observe(
        snapshot: WorldSnapshot['dungeonDoorCry'],
        position: Vector2,
        now: number
    ): void {
        const previous = this.previousPosition
        this.previousPosition = { ...position }
        if (this.approach && !onApproach(position, this.approach)) this.approach = undefined
        if (!snapshot) {
            this.stopPlayback()
            return
        }
        const { trigger } = snapshot
        if (!trigger || this.approach) return
        this.approach = trigger.approach
        // Becoming alone on the same tile is not another step onto the approach.
        if (previous && onApproach(previous, trigger.approach)) return
        if (this.pending || this.voice?.track.isPlaying === true) return
        this.pending = {
            doorId: trigger.doorId,
            clip: this.random() < 0.5 ? clips[0] : clips[1],
            expiresAt: now + decodeGraceMs,
            volume: approachVolume,
        }
    }

    public opened(doorId: string): void {
        if (this.pending?.doorId === doorId) this.pending.volume = 1
        if (this.voice?.doorId === doorId) this.voice.track.volume = 1
    }

    public update(now: number): void {
        if (this.voice?.track.isStopped === true) this.voice = undefined
        const pending = this.pending
        if (!pending) return
        if (now >= pending.expiresAt) {
            this.pending = undefined
            return
        }
        this.sounds.request(pending.clip)
        if (!this.sounds.isReady(pending.clip)) return
        this.pending = undefined
        const track = this.sounds.play(pending.clip, { loop: false, volume: pending.volume })
        if (track) this.voice = { doorId: pending.doorId, track }
    }

    public clear(): void {
        this.approach = undefined
        this.previousPosition = undefined
        this.stopPlayback()
    }

    public stopPlayback(): void {
        this.pending = undefined
        this.voice?.track.stop()
        this.voice = undefined
    }
}
