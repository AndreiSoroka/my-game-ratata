import { type AbilityId, isFireSpell } from '@my-game-ratata/contracts'

import { abilityUsage } from '@/entities/progression'
import { abilityName, tGame } from '@/shared/lib/i18n'

import type { HotbarEmit, HotbarProps } from './hotbarActions'
import type { HotbarBinding } from './hotbarBindings'
import { combatAddress } from './hotbarCombatTarget'
import type { createGestures } from './hotbarGestures'

type ManualMagicId = Extract<
    AbilityId,
    | 'fireball'
    | 'greater_fireball'
    | 'barrier'
    | 'chains'
    | 'blink'
    | 'dispel_magic'
    | 'city_portal'
>

function isManualMagic(id: AbilityId): id is ManualMagicId {
    return (
        isFireSpell(id) ||
        id === 'barrier' ||
        id === 'chains' ||
        id === 'blink' ||
        id === 'dispel_magic' ||
        id === 'city_portal'
    )
}

export function magicUnavailable(id: AbilityId, props: HotbarProps): string | undefined {
    const { player } = props
    const channel = player.abilities?.magicChannel
    if (channel && (id !== 'dispel_magic' || channel.abilityId !== 'chains'))
        return tGame('game.world.channelingSpell')
    if (id === 'blink' && player.abilities?.rootedUntil) return tGame('game.world.movementBound')
    return undefined
}

export function activateMagic(
    binding: HotbarBinding,
    props: HotbarProps,
    known: AbilityId[],
    unavailable: (binding: HotbarBinding) => string | undefined,
    gestures: ReturnType<typeof createGestures>,
    emit: HotbarEmit
): boolean {
    if (binding.kind !== 'ability' || !isManualMagic(binding.id)) return false
    if (!known.includes(binding.id) || unavailable(binding)) return true
    gestures.reset()
    emit('command', {
        type: 'use_ability',
        abilityId: binding.id,
        ...(isFireSpell(binding.id) ? combatAddress(props, binding.id) : undefined),
    })
    return true
}

export function magicActionTooltip(
    binding: HotbarBinding | null,
    props: HotbarProps
): string | undefined {
    if (binding?.kind !== 'ability' || !isManualMagic(binding.id)) return undefined
    const id = binding.id
    const usage = abilityUsage(props.player, id)
    return [
        abilityName(id),
        usage.manaFraction && usage.mana === 0
            ? tGame('game.knowledge.maximumMana', { percent: Math.round(usage.manaFraction * 100) })
            : `${usage.mana} MP`,
        usage.manaPerSecond ? tGame('game.world.manaPerSecond', { mana: usage.manaPerSecond }) : '',
        usage.durationMs
            ? tGame('game.world.secondsValue', { seconds: usage.durationMs / 1000 })
            : '',
        ...magicNotes(id, props),
    ]
        .filter(Boolean)
        .join(' · ')
}

function magicNotes(id: ManualMagicId, props: HotbarProps): string[] {
    switch (id) {
        case 'fireball':
        case 'greater_fireball':
            return [fireSpellAimLabel(id, props), tGame('game.world.blastHitsAll')]
        case 'chains':
            return [tGame('game.world.bindsMovement')]
        case 'blink':
            return [tGame('game.world.blinkBackward')]
        case 'dispel_magic':
            return [tGame('game.world.dispelBothSides')]
        case 'city_portal':
            return [tGame('game.world.portalForEnemies')]
        case 'barrier':
            return []
    }
}

function fireSpellAimLabel(id: 'fireball' | 'greater_fireball', props: HotbarProps): string {
    const address = combatAddress(props, id)
    if (address?.target) return tGame('game.world.selectedGrave')
    if (address?.targetId && props.target) return props.target.nickname
    return tGame('game.world.forward')
}
