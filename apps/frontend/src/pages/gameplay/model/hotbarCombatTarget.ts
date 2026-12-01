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
    if (abilityId === 'defensive_stance') return undefined
    const aim = abilityId ?? basicRangedAbility(props.player.basicAttackKind)
    return aimedGraveAddress(props, aim) ?? aimedCharacterAddress(props, aim)
}

function aimedGraveAddress(
    { grave, canReachGrave, player, tileSize }: HotbarProps,
    aim: AbilityId | undefined
): CombatAddress | undefined {
    if (aim === 'sniper_shot' || grave?.phase !== 'active' || canReachGrave?.(grave) === false)
        return undefined
    return aim === undefined || aimedAttackInReach(player, grave.position, aim, tileSize, false)
        ? { target: { kind: 'grave', id: grave.id } }
        : undefined
}

function aimedCharacterAddress(
    { target, canReach, player, tileSize }: HotbarProps,
    aim: AbilityId | undefined
): CombatAddress | undefined {
    if (!target || !isLivingTarget(target) || canReach?.(target) === false) return undefined
    if (!isFireSpell(aim ?? '') && !attackableTarget(target, player)) return undefined
    return aim === undefined || aimedAttackInReach(player, target.position, aim, tileSize)
        ? { targetId: target.id }
        : undefined
}

function isLivingTarget(target: CharacterSnapshot): boolean {
    return target.alive && !target.tags.includes('offline') && !target.life?.retired
}
