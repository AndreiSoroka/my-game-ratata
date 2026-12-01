import { resolveCombatWeapon } from '@my-game-ratata/contracts'

import { tGame } from '@/shared/lib/i18n'

import type { HotbarEmit, HotbarProps } from './hotbarActions'
import type { CombatAddress } from './hotbarCombatTarget'
import type { createGestures } from './hotbarGestures'

export function basicAttackUnavailable(props: HotbarProps, cooldown: number): string | undefined {
    if (attackWeaponBroken(props)) return tGame('game.world.weaponBroken')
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
    const address = resolveAttackAddress(props, acquired, selectedAddress)
    const attack = address ? ({ kind: 'attack', ...address } as const) : null
    const repeating = gestures.repeat(index, { kind: 'attack' }, attack)
    keepAcquiredSelection(acquired, props.target?.id, gestures)
    if (repeating) return
    if (attack && approachesMeleeTarget(props, address)) {
        emit('command', { type: 'auto_action', action: { ...attack, once: true } })
        gestures.markAttackPending(attack)
    } else if (props.player.cooldowns.attackMsLeft <= 0) {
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
    return selectedAddress?.target || !props.acquireAttackTarget ? selectedAddress : undefined
}

function approachesMeleeTarget(
    { player, approachGrave }: HotbarProps,
    address: CombatAddress | undefined
): boolean {
    return (
        (player.basicAttackKind ?? 'melee') === 'melee' &&
        (address?.targetId !== undefined || approachGrave === true)
    )
}
