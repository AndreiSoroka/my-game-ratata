import type {
    ConstellationId,
    ConstellationNodeSnapshot,
    HeroClass,
} from '@my-game-ratata/contracts'
import { computed, ref } from 'vue'

import { gameLocale, masteryName, tLocalized } from '@/shared/lib/i18n'
import { createRandomId } from '@/shared/lib/random-id'

import { buildConstellationDebugSnapshot } from './constellationDebugData'
import {
    type ConstellationDebugSettings,
    readConstellationDebugSettings,
    writeConstellationDebugSettings,
} from './constellationDebugSettings'
import { useConstellationBuild } from './useConstellationBuild'

export interface ConstellationDebugOptions {
    syncUrl?: boolean
    initialHeroClass?: HeroClass
    initialSeed?: string
}

export function useConstellationDebug(options: ConstellationDebugOptions) {
    const settings = ref(initialSettings(options))
    const draftSeed = ref(settings.value.seed)
    const query = ref('')
    const path = ref<ConstellationId | ''>('')
    const generation = ref(0)
    const sky = computed(() => buildConstellationDebugSnapshot(settings.value))
    const build = useConstellationBuild(() => settings.value.heroClass)
    const selectedId = ref(sky.value.layout?.centerNodeId ?? sky.value.nodes[0]!.id)
    const selected = computed(() => sky.value.nodes.find((node) => node.id === selectedId.value)!)
    const pathNames = computed(
        () => new Map(sky.value.paths.map((entry) => [entry.id, masteryName(entry.id)]))
    )
    const starNames = computed(
        () =>
            new Map(
                sky.value.nodes.map((node) => [
                    node.id,
                    tLocalized(node.nameMessage, node.name ?? node.id),
                ])
            )
    )
    const filtered = computed(() => {
        const terms = query.value.trim().toLocaleLowerCase(gameLocale.value).split(/\s+/u)
        return sky.value.nodes.filter(
            (node) =>
                (!path.value || node.constellationId === path.value) &&
                (!terms[0] ||
                    matchesQuery(
                        node,
                        terms,
                        starNames.value.get(node.id),
                        pathNames.value.get(node.constellationId)
                    ))
        )
    })
    function apply(next: ConstellationDebugSettings): void {
        settings.value = next
        draftSeed.value = next.seed
        selectedId.value = sky.value.layout?.centerNodeId ?? sky.value.nodes[0]!.id
        generation.value += 1
        if (options.syncUrl) writeConstellationDebugSettings(next)
    }
    function applySeed(): void {
        const seed = draftSeed.value.trim().slice(0, 128)
        if (seed) apply({ ...settings.value, seed })
    }
    return {
        ...build,
        settings,
        draftSeed,
        query,
        path,
        generation,
        sky,
        selectedId,
        selected,
        pathNames,
        starNames,
        filtered,
        applySeed,
        changeClass: (heroClass: HeroClass) =>
            apply({ heroClass, seed: draftSeed.value.trim().slice(0, 128) || settings.value.seed }),
        newMap: () => apply({ ...settings.value, seed: createRandomId() }),
    }
}
function initialSettings(options: ConstellationDebugOptions): ConstellationDebugSettings {
    const fromUrl = options.syncUrl
        ? readConstellationDebugSettings(new URL(window.location.href))
        : { heroClass: 'cleric' as const, seed: 'cleric-demo' }
    return {
        heroClass: options.initialHeroClass ?? fromUrl.heroClass,
        seed: options.initialSeed ?? fromUrl.seed,
    }
}
function matchesQuery(
    node: ConstellationNodeSnapshot,
    terms: string[],
    name?: string,
    pathName?: string
): boolean {
    const text = [node.id, name, tLocalized(node.descriptionMessage, node.description), pathName]
        .join(' ')
        .toLocaleLowerCase(gameLocale.value)
    return terms.every((part) => text.includes(part))
}

export function focusDebugList(event: KeyboardEvent, list: HTMLUListElement | undefined): void {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.code)) return
    const buttons = [...(list?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    if (!buttons.length) return
    const current = buttons.findIndex((button) => button === document.activeElement)
    const next =
        event.code === 'Home'
            ? 0
            : event.code === 'End'
              ? buttons.length - 1
              : (current + (event.code === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length
    event.preventDefault()
    buttons[next]?.focus()
}

export function toggleDebugListStar(
    event: KeyboardEvent,
    id: string,
    toggle: (id: string) => void
): void {
    if (event.code !== 'Space') return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) toggle(id)
}
