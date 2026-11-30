import type { HerbKind } from '@my-game-ratata/contracts'

const plantFrames: Record<HerbKind | 'unknown' | 'fiber', number> = {
    unknown: 0,
    healing: 1,
    poisonous: 2,
    common: 3,
    magical: 4,
    fiber: 5,
}

const frameSize = 16

export function plantFrameFor(kind: 'herbs' | 'fiber', herbKind?: HerbKind): number {
    return plantFrames[kind === 'fiber' ? 'fiber' : (herbKind ?? 'unknown')]
}

export function plantFrameSource(frame: number) {
    return { width: frameSize, height: frameSize, x: frame * frameSize, y: 0 }
}
