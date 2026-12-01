import {
    type AbilityId,
    type CharacterSnapshot,
    isFireSpell,
    type WorldCombatTarget,
} from '@my-game-ratata/contracts'

import {
    aimedAttackInReach,
    attackableTarget,
    basicRangedAbility,
} from '../../../game/ui/combatTargeting'
import type { HotbarProps } from './hotbarActions'

export type CombatAddress =
    { target: WorldCombatTarget; targetId?: never } | { targetId: string; target?: never }

export function combatAddress(
    props: HotbarProps,
    abilityId?: AbilityId
): CombatAddress | undefined {
    const aim = abilityId ?? basicRangedAbility(props.player.basicAttackKind)
    const address = focusedCombatAddress(props, aim)
    const position = address?.target ? props.grave?.position : props.target?.position
    return aim &&
        position &&
        !aimedAttackInReach(props.player, position, aim, props.tileSize, !address?.target)
        ? undefined
        : address
}

/** A visible, compatible focus may still need an approach before the attack can start. */
export function focusedCombatAddress(
    props: HotbarProps,
    abilityId: AbilityId | undefined
): CombatAddress | undefined {
    if (abilityId === 'defensive_stance') return undefined
    return focusedGraveAddress(props, abilityId) ?? focusedCharacterAddress(props, abilityId)
}

function focusedGraveAddress(
    { grave, canReachGrave }: HotbarProps,
    abilityId: AbilityId | undefined
): CombatAddress | undefined {
    if (
        grave?.phase === 'active' &&
        abilityId !== 'sniper_shot' &&
        canReachGrave?.(grave) !== false
    )
        return { target: { kind: 'grave', id: grave.id } }
}

function focusedCharacterAddress(
    { target, canReach, player }: HotbarProps,
    abilityId: AbilityId | undefined
): CombatAddress | undefined {
    if (!target || !isLivingTarget(target) || canReach?.(target) === false) return undefined
    if (!isFireSpell(abilityId ?? '') && !attackableTarget(target, player)) return undefined
    return { targetId: target.id }
}

function isLivingTarget(target: CharacterSnapshot): boolean {
    return target.alive && !target.tags.includes('offline') && !target.life?.retired
}
