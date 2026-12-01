<script setup lang="ts">
import type { HeroClass } from '@my-game-ratata/contracts'
import { computed, nextTick, ref, watch } from 'vue'

import { ConstellationStarCard } from '@/entities/constellations'
import { backgroundName, masteryName, tGame } from '@/shared/lib/i18n'
import { UiButton, UiFrame, UiInput, UiSelect } from '@/shared/ui/common'
import { ConstellationAtlasWidget } from '@/widgets/constellation-atlas'

import { debugCardForBuild } from '../model/constellationDebugData'
import { debugHeroClasses } from '../model/constellationDebugSettings'
import {
    type ConstellationDebugOptions,
    focusDebugList,
    toggleDebugListStar,
    useConstellationDebug,
} from '../model/useConstellationDebug'
import { provideConstellationDebugPanels } from '../model/useConstellationDebugPanels'
import ConstellationBuildFeedback from './ConstellationBuildFeedback.vue'
import ConstellationBuildStatus from './ConstellationBuildStatus.vue'
import ConstellationBuildSummary from './ConstellationBuildSummary.vue'
import ConstellationBuildToolbar from './ConstellationBuildToolbar.vue'
import ConstellationDebugChance from './ConstellationDebugChance.vue'
import ConstellationDebugUnlock from './ConstellationDebugUnlock.vue'
import ConstellationMasterySummary from './ConstellationMasterySummary.vue'

const props = withDefaults(defineProps<ConstellationDebugOptions>(), { syncUrl: true })
const {
    enabledStarIds,
    feedback,
    lastCascade,
    toggle,
    clearFeedback,
    pauseNotice,
    resumeNotice,
    clear,
    enableAll,
    reset,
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
    changeClass,
    newMap,
} = useConstellationDebug(props)
const atlas = ref<InstanceType<typeof ConstellationAtlasWidget>>()
const list = ref<HTMLUListElement>()
const detailsPanel = ref<HTMLElement>()
const debugPanels = provideConstellationDebugPanels()
const characterKnowledge = ref(false)
const selectedCard = computed(() =>
    debugCardForBuild(selected.value, enabledStarIds.value, characterKnowledge.value)
)
function selectNode(id: string): void {
    selectedId.value = id
    clearFeedback()
}
watch(selectedId, () => {
    if (detailsPanel.value) detailsPanel.value.scrollTop = 0
})
function inspectParent(id: string): void {
    atlas.value?.focusNode(id)
    document.getElementById('debug-sky')?.scrollIntoView?.({ block: 'start' })
}
async function showSummary(): Promise<void> {
    debugPanels.result = true
    await nextTick()
    detailsPanel.value?.querySelector('#debug-build-result')?.scrollIntoView?.({ block: 'start' })
}
</script>
<template>
    <main class="constellation-debug" data-testid="constellation-debug">
        <header class="debug-header">
            <div class="debug-header-line">
                <h1>{{ tGame('game.constellationDebug.title') }}</h1>
                <a href="/">{{ tGame('game.constellationDebug.returnToGame') }}</a>
            </div>
            <p>{{ tGame('game.constellationDebug.starCount', { count: sky.nodes.length }) }}</p>
        </header>
        <form class="debug-settings" @submit.prevent="applySeed">
            <label
                >{{ tGame('game.constellationDebug.mapClass') }}
                <UiSelect
                    :border-width="4"
                    data-testid="debug-class"
                    :value="settings.heroClass"
                    @change="changeClass(($event.target as HTMLSelectElement).value as HeroClass)"
                >
                    <option v-for="hero in debugHeroClasses" :key="hero" :value="hero">
                        {{ backgroundName(hero) }}
                    </option>
                </UiSelect>
            </label>
            <label
                >{{ tGame('game.constellationDebug.mapSeed') }}
                <UiInput
                    :border-width="4"
                    v-model="draftSeed"
                    data-testid="debug-seed"
                    type="text"
                    required
                    autocomplete="off"
                    maxlength="128"
                    spellcheck="false"
                />
            </label>
            <UiButton
                variant="primary"
                size="compact"
                data-testid="debug-apply"
                type="submit"
                :disabled="!draftSeed.trim()"
            >
                {{ tGame('game.constellationDebug.applySeed') }}
            </UiButton>
            <UiButton size="compact" data-testid="debug-regenerate" @click="newMap">
                {{ tGame('game.constellationDebug.newMap') }}
            </UiButton>
        </form>
        <ConstellationBuildToolbar
            :count="enabledStarIds.size"
            :total="sky.nodes.length"
            @clear="clear"
            @all="enableAll"
            @reset="reset"
        />
        <label class="debug-build-help">
            <UiInput
                v-model="characterKnowledge"
                type="checkbox"
                data-testid="debug-character-knowledge"
            />
            {{ tGame('game.constellationDebug.characterKnowledge') }}
        </label>
        <p class="debug-build-help">
            {{ tGame('game.constellationDebug.buildHelp') }}
        </p>
        <ConstellationAtlasWidget
            ref="atlas"
            class="debug-workspace"
            map-id="debug-sky"
            :map-key="generation"
            :constellation="sky"
            :selected-star="selectedCard"
            :enabled-star-ids="enabledStarIds"
            @select="selectNode"
            @activate="toggle"
        >
            <template #sidebar="{ node }">
                <aside
                    class="debug-sidebar"
                    :aria-label="tGame('game.constellationDebug.starCatalog')"
                >
                    <div
                        ref="detailsPanel"
                        class="debug-selected-details"
                        tabindex="0"
                        :aria-label="tGame('game.constellationDebug.selectedStarDescription')"
                    >
                        <nav
                            class="debug-card-nav"
                            :aria-label="tGame('game.constellationDebug.cardActions')"
                        >
                            <a class="debug-map-link game-frame-host" href="#debug-sky"
                                ><UiFrame variant="inset" />{{
                                    tGame('game.constellationDebug.showOnMap')
                                }}</a
                            ><UiButton
                                size="compact"
                                class="debug-summary-link"
                                data-testid="debug-show-summary"
                                @click="showSummary"
                            >
                                {{ tGame('game.constellationDebug.summary') }}
                            </UiButton>
                        </nav>
                        <ConstellationBuildStatus
                            :name="starNames.get(selected.id) ?? selected.id"
                            :enabled="enabledStarIds.has(selectedId)"
                            @toggle="toggle(selectedId)"
                        />
                        <div id="debug-star-details" data-testid="selected-star-card">
                            <ConstellationStarCard v-if="node" :node="node" />
                        </div>
                        <ConstellationMasterySummary
                            :path="selected.constellationId"
                            :active-ids="enabledStarIds"
                            :hero-class="settings.heroClass"
                        />
                        <ConstellationBuildSummary
                            :node-id="selectedId"
                            :path="selected.constellationId"
                            :active-ids="enabledStarIds"
                        />
                        <ConstellationDebugChance
                            :node-id="selectedId"
                            :enabled-star-ids="enabledStarIds"
                        />
                        <ConstellationDebugUnlock
                            :node-id="selectedId"
                            :active-ids="enabledStarIds"
                            :hero-class="settings.heroClass"
                        />
                    </div>
                    <section class="debug-catalog game-frame-host">
                        <UiFrame variant="panel" />
                        <div class="debug-filters">
                            <label
                                >{{ tGame('game.constellationDebug.findStar') }}
                                <UiInput
                                    :border-width="4"
                                    v-model="query"
                                    data-testid="debug-search"
                                    type="search"
                                    autocomplete="off"
                                />
                            </label>
                            <label
                                >{{ tGame('game.constellationDebug.constellation') }}
                                <UiSelect :border-width="4" v-model="path" data-testid="debug-path">
                                    <option value="">
                                        {{ tGame('game.constellationDebug.allConstellations') }}
                                    </option>
                                    <option
                                        v-for="entry in sky.paths"
                                        :key="entry.id"
                                        :value="entry.id"
                                    >
                                        {{ masteryName(entry.id) }}
                                    </option>
                                </UiSelect>
                            </label>
                        </div>
                        <ul
                            v-if="filtered.length"
                            ref="list"
                            data-testid="debug-star-list"
                            class="debug-star-list"
                            :aria-label="tGame('game.constellationDebug.stars')"
                            @keydown="focusDebugList($event, list)"
                        >
                            <li v-for="node in filtered" :key="node.id" class="debug-star-row">
                                <UiButton
                                    size="compact"
                                    :data-star-id="node.id"
                                    :aria-pressed="selectedId === node.id"
                                    :selected="selectedId === node.id"
                                    aria-controls="debug-star-details"
                                    @click="atlas?.focusNode(node.id)"
                                    @keydown="toggleDebugListStar($event, node.id, toggle)"
                                >
                                    <strong>{{ starNames.get(node.id) }}</strong>
                                    <span>{{ pathNames.get(node.constellationId) }}</span>
                                </UiButton>
                                <UiButton
                                    size="compact"
                                    role="switch"
                                    class="debug-star-toggle"
                                    :data-star-toggle="node.id"
                                    :aria-label="
                                        tGame('game.constellationDebug.inBuild', {
                                            name: starNames.get(node.id) ?? node.id,
                                        })
                                    "
                                    :aria-checked="enabledStarIds.has(node.id)"
                                    :selected="enabledStarIds.has(node.id)"
                                    @click="toggle(node.id)"
                                >
                                    {{ enabledStarIds.has(node.id) ? '✓' : '+' }}
                                </UiButton>
                            </li>
                        </ul>
                        <p v-else class="debug-empty" role="status">
                            {{ tGame('game.constellationDebug.noStars') }}
                        </p>
                    </section>
                </aside>
            </template>
        </ConstellationAtlasWidget>
        <ConstellationBuildFeedback
            :feedback="feedback"
            :cascade="lastCascade"
            :nodes="sky.nodes"
            @inspect="inspectParent"
            @pause="pauseNotice"
            @resume="resumeNotice"
        />
    </main>
</template>
<style scoped src="./constellationDebug.css"></style>
