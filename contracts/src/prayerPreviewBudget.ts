import type { ExactHealthSnapshot } from './health'
import type { PreviewContext, PreviewTarget } from './prayerPreviewTypes'

export function affordableMotherPreview(
    context: PreviewContext,
    primary: PreviewTarget[],
    limit: number,
    kara: PreviewTarget[]
): PreviewTarget[] {
    const mana = context.player.resources.mana
    // A segmented bar reveals only readiness for the first target. Show possible collateral.
    if (mana.kind !== 'exact') {
        return [...primary.slice(0, limit), ...kara]
    }
    const fraction = context.parameters.cost?.healingManaFraction ?? 0
    const mandatoryId = fraction > 0 ? context.player.id : undefined
    if (mandatoryId !== undefined && primary[0]?.id !== mandatoryId) {
        return []
    }
    const price =
        context.parameters.cost?.manaPerTarget ?? context.parameters.manaCost
    const spend = motherPreviewSpend(mana, price, fraction)
    const approved = affordablePrimary(primary, limit, spend, mandatoryId)
    return approved === undefined ? [] : [...approved, ...kara.filter(spend)]
}

function motherPreviewSpend(
    mana: ExactHealthSnapshot,
    price: number,
    fraction: number
): (target: PreviewTarget) => boolean {
    let remaining = mana.current
    return (target) => {
        const cost =
            fraction > 0 && target.mode === 'restore'
                ? fraction * mana.max
                : price
        if (remaining + 1e-9 < cost) {
            return false
        }
        remaining -= cost
        return true
    }
}

function affordablePrimary(
    primary: PreviewTarget[],
    limit: number,
    spend: (target: PreviewTarget) => boolean,
    mandatoryId?: string
): PreviewTarget[] | undefined {
    const approved: PreviewTarget[] = []
    for (const target of primary) {
        if (approved.length >= limit) {
            break
        }
        if (spend(target)) {
            approved.push(target)
        } else if (target.id === mandatoryId) {
            return undefined
        }
    }
    return primary.length > 0 && approved.length === 0 ? undefined : approved
}
