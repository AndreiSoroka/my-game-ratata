import type { CharacterVisualId } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'

const deathVisuals = new WeakMap<GameCharacter, CharacterVisualId>()

export function rememberDeathVisual(character: GameCharacter): void {
    deathVisuals.set(character, displayVisualId(character))
}

export function displayVisualId(character: GameCharacter): CharacterVisualId {
    const deathVisualId = character.alive
        ? undefined
        : deathVisuals.get(character)
    if (deathVisualId !== undefined) {
        return deathVisualId
    }
    return character.visualId === 'skeleton' &&
        character.equipment.weapon === undefined
        ? 'skeleton_swordless'
        : character.visualId
}
