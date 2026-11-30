import { resolveCombatWeapon, type WorldCombatTarget } from '@my-game-ratata/contracts'

import { tGame } from '@/shared/lib/i18n'

import type { HotbarEmit, HotbarProps } from './hotbarActions'
import type { createGestures } from './hotbarGestures'

export type CombatAddress =
    { target: WorldCombatTarget; targetId?: never } | { targetId: string; target?: never }

export function basicAttackUnavailable(
    props: HotbarProps,
    cooldown: number,
    ruinedGrave = props.grave?.phase === 'ruined' && !props.hasHostileAttackTarget?.()
): string | undefined {
    if (attackWeaponBroken(props)) return tGame('game.world.weaponBroken')
    if (ruinedGrave) return tGame('game.world.graveDestroyed')
    return cooldown > 0 ? tGame('game.world.attackOnCooldown') : undefined
}

export function activateBasicAttack(
    props: HotbarProps,
    emit: HotbarEmit,
    gestures: ReturnType<typeof createGestures>,
    index: number,
    selectedAddress: CombatAddress | undefined
): void {
    if (attackWeaponBroken(props)) return
    const acquired = props.acquireAttackTarget?.()
    if (!acquired && props.objectTarget) return
    const address = resolveAttackAddress(props, acquired, selectedAddress)
    const attack = address ? ({ kind: 'attack', ...address } as const) : null
    const repeating = gestures.repeat(index, { kind: 'attack' }, attack)
    keepAcquiredSelection(acquired, props.target?.id, gestures)
    if (repeating) return
    if (attack && approachesMeleeTarget(props, acquired !== undefined)) {
        emit('command', { type: 'auto_action', action: { ...attack, once: true } })
        gestures.markAttackPending(attack)
    } else if (canAttackImmediately(props, acquired)) {
        emit('command', { type: 'attack', ...address })
    }
    if (attack) gestures.remember(index, attack)
}

function keepAcquiredSelection(
    acquiredId: string | undefined,
    previousId: string | undefined,
    gestures: ReturnType<typeof createGestures>
): void {
    if (acquiredId && acquiredId !== previousId)
        gestures.keepAttackSelection(`character:${acquiredId}`)
}

function attackWeaponBroken({ player }: HotbarProps): boolean {
    return resolveCombatWeapon(player.archetype, player.equipment.weapon).broken
}

function resolveAttackAddress(
    props: HotbarProps,
    acquired: string | undefined,
    selectedAddress: CombatAddress | undefined
): CombatAddress | undefined {
    if (acquired) return { targetId: acquired }
    return props.grave || props.target?.trainingTarget || !props.acquireAttackTarget
        ? selectedAddress
        : undefined
}

function approachesMeleeTarget(
    { player, grave, approachGrave }: HotbarProps,
    acquiredCharacter: boolean
): boolean {
    return (
        (player.basicAttackKind ?? 'melee') === 'melee' &&
        (acquiredCharacter || !grave || (approachGrave === true && grave.phase === 'active'))
    )
}

function canAttackImmediately(props: HotbarProps, acquired: string | undefined): boolean {
    return (
        props.player.cooldowns.attackMsLeft <= 0 &&
        (acquired !== undefined || props.grave?.phase !== 'ruined')
    )
}
