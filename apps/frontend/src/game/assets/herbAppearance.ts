import { type AdventureResourceNode, HERB_ITEM_IDS } from '@my-game-ratata/contracts'

export function herbItemForNode({ herbKind }: Pick<AdventureResourceNode, 'herbKind'>) {
    return herbKind === undefined ? 'unknown_herb' : HERB_ITEM_IDS[herbKind]
}
