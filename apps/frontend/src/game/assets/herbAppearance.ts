import { type AdventureResourceNode, HERB_ITEM_IDS, type HerbKind } from '@my-game-ratata/contracts'

const herbFrames: Record<HerbKind | 'unknown', number> = {
    unknown: 0,
    healing: 1,
    poisonous: 2,
    common: 3,
    magical: 4,
}

const frameSize = 16

export function herbItemForNode({ herbKind }: Pick<AdventureResourceNode, 'herbKind'>) {
    return herbKind === undefined ? 'unknown_herb' : HERB_ITEM_IDS[herbKind]
}

export function herbFrameForNode({ herbKind }: Pick<AdventureResourceNode, 'herbKind'>): number {
    return herbFrames[herbKind ?? 'unknown']
}

export function herbFrameSource(frame: number) {
    return { width: frameSize, height: frameSize, x: frame * frameSize, y: 0 }
}
