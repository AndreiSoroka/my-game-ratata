import type { WorldChestSnapshot } from '@my-game-ratata/contracts'

import { characterName, tGame, tLocalized } from '@/shared/lib/i18n'

type Container = Pick<WorldChestSnapshot, 'label' | 'kind' | 'title' | 'titleMessage'>
const defaultLabels = {
    chest: 'game.world.chest',
    corpse: 'game.world.body',
    barrel: 'game.world.barrel',
    crate: 'game.world.crate',
    dresser: 'game.world.dresser',
    jar: 'game.world.jar',
    tub: 'game.world.tub',
    cart: 'game.world.cart',
} as const

export function containerOwnerName({ label, title }: Container): string | undefined {
    if (label?.kind === 'bodyOf') return characterName(label.characterId, label.nickname)
    // Older snapshots only included the assembled Russian corpse title.
    return label === undefined ? title?.match(/^Тело: (.+)$/u)?.[1] : undefined
}

export function containerLabel(container: Container): string {
    const { label, kind, title } = container
    if (label?.kind === 'bodyOf')
        return tGame('game.world.bodyOf', {
            name: characterName(label.characterId, label.nickname),
        })
    if (label) return tGame(`game.world.${label.kind}`)
    if (kind === 'corpse') {
        const name = containerOwnerName(container)
        if (name !== undefined) return tGame('game.world.bodyOf', { name })
    }
    const defaultLabel = tGame(defaultLabels[kind ?? 'chest'])
    return kind === 'cart'
        ? defaultLabel
        : tLocalized(container.titleMessage, title ?? defaultLabel)
}
