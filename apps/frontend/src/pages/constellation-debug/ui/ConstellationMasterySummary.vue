<script setup lang="ts">
import {
    backgroundMasteryMultiplier,
    backgroundMasteryRewardMicros,
    type ConstellationId,
    formatMasteryExperience,
    type HeroClass,
    MASTERY_XP_SCALE,
    masteryConflict,
    masteryRewardsForConstellation,
    masteryThreshold,
    masteryTotalExperience,
} from '@my-game-ratata/contracts'
import { computed, ref } from 'vue'

import { displayMasteryExperience } from '@/entities/progression'
import { formatGameNumber, masteryName, tGame } from '@/shared/lib/i18n'
import { UiFrame, UiSelect } from '@/shared/ui/common'

import { constellationBuildLevels, paidConstellationStars } from '../model/constellationMasteryPlan'
import { useConstellationDebugPanels } from '../model/useConstellationDebugPanels'

const props = defineProps<{
    path: ConstellationId
    activeIds: ReadonlySet<string>
    heroClass: HeroClass
}>()
const panels = useConstellationDebugPanels()
const selectedRewards = ref<Record<string, string>>({})
const levels = computed(() => constellationBuildLevels(props.activeIds, props.heroClass))
const level = computed(() => levels.value[props.path])
const rewardNodes: Partial<Record<string, string>> = {
    prayerHarm: 'prayer.harm',
    fireballHit: 'magic.fireball',
    greaterFireballHit: 'magic.greater_fireball',
}
const rewards = computed(() =>
    masteryRewardsForConstellation(props.path).filter((entry) => {
        const required =
            entry.id === 'resurrection' ? `${props.path}.revive` : rewardNodes[entry.id]
        return required === undefined || props.activeIds.has(required)
    })
)
const reward = computed(
    () =>
        rewards.value.find((entry) => entry.id === selectedRewards.value[props.path]) ??
        rewards.value.at(0)
)
const conflict = computed(() =>
    props.path === 'slime' ? 1 : masteryConflict(levels.value, props.path)
)
const backgroundMultiplier = computed(() =>
    backgroundMasteryMultiplier(props.heroClass, props.path)
)
const rate = computed(() => {
    if (!reward.value) return 0n
    if (props.path === 'slime') return BigInt(reward.value.experience) * MASTERY_XP_SCALE
    return backgroundMasteryRewardMicros(
        reward.value.experience,
        conflict.value,
        props.heroClass,
        props.path
    )
})
const threshold = computed(() => masteryThreshold(level.value))
const repetitions = computed(() =>
    rate.value > 0n ? (threshold.value + rate.value - 1n) / rate.value : 0n
)
const pending = computed(() =>
    props.path === 'artisan' || props.path === 'slime'
        ? 0
        : level.value - paidConstellationStars(props.activeIds, props.path, props.heroClass)
)
const xp = (value: bigint) => displayMasteryExperience(formatMasteryExperience(value))
const percent = (value: number) =>
    formatGameNumber(value, { style: 'percent', maximumFractionDigits: 2 })
</script>
<template>
    <details
        class="mastery-summary game-frame-host"
        data-testid="debug-mastery-summary"
        :aria-label="tGame('game.constellationDebug.selectedMasteryProgression')"
        :open="panels.mastery"
        @toggle.self="panels.mastery = ($event.currentTarget as HTMLDetailsElement).open"
    >
        <summary @keydown.stop @keyup.stop>
            <UiFrame variant="panel" />{{ tGame('game.constellationDebug.masteryProgression') }}
        </summary>
        <div v-if="reward" class="mastery-content">
            <h2>
                {{ tGame('game.constellationDebug.requiredMastery', { name: masteryName(path) }) }}
                <strong data-testid="debug-mastery-level">{{ level }}</strong>
            </h2>
            <p>
                {{ tGame('game.constellationDebug.forBuild') }}
                <strong data-testid="debug-mastery-total">{{
                    tGame('game.constellationDebug.experience', {
                        experience: xp(masteryTotalExperience(level)),
                    })
                }}</strong>
                {{ tGame('game.constellationDebug.fromBeginning') }}
            </p>
            <p v-if="pending" data-testid="debug-mastery-pending">
                {{ tGame('game.constellationDebug.pendingUnlocks', { count: pending }) }}
            </p>
            <label
                >{{ tGame('game.constellationDebug.exampleAction') }}
                <UiSelect
                    :border-width="4"
                    :value="reward.id"
                    data-testid="debug-mastery-reward"
                    @change="selectedRewards[path] = ($event.target as HTMLSelectElement).value"
                >
                    <option v-for="entry in rewards" :key="entry.id" :value="entry.id">
                        {{
                            tGame('game.constellationDebug.experienceAction', {
                                action: tGame(`game.constellationDebug.reward_${entry.id}`),
                                experience: entry.experience,
                            })
                        }}
                    </option>
                </UiSelect>
            </label>
            <dl>
                <div>
                    <dt>
                        {{
                            tGame('game.constellationDebug.xpFactors', {
                                base: reward.experience,
                                background: Math.round((backgroundMultiplier - 1) * 100),
                                conflict: conflict < 1 ? `−${percent(1 - conflict)}` : '0%',
                            })
                        }}
                    </dt>
                    <dd data-testid="debug-mastery-rate">
                        {{ tGame('game.constellationDebug.experience', { experience: xp(rate) }) }}
                    </dd>
                </div>
                <div>
                    <dt>{{ tGame('game.constellationDebug.untilNextLevel') }}</dt>
                    <dd data-testid="debug-mastery-next">
                        {{
                            tGame('game.constellationDebug.repetitions', {
                                count: repetitions.toString(),
                                threshold: xp(threshold),
                            })
                        }}
                    </dd>
                </div>
            </dl>
            <p class="mastery-note">
                {{ tGame('game.constellationDebug.nextMasteryAssumptions') }}
            </p>
        </div>
        <div v-else class="mastery-content">
            <h2>{{ masteryName(path) }}</h2>
            <p v-if="path === 'fat_zombie'">
                {{ tGame('game.constellationDebug.killUnlock') }}
            </p>
        </div>
    </details>
</template>
<style scoped>
.mastery-summary {
    border: 1px solid transparent;
    border-top: 0;
    font-size: 12px;
    line-height: 1.5;
}
summary {
    padding: 12px 14px;
    min-height: 44px;
    box-sizing: border-box;
    color: #e8d6aa;
    font-size: 14px;
    cursor: pointer;
}
summary:focus-visible {
    outline: 2px solid #ffe0a1;
    outline-offset: -3px;
}
.mastery-content {
    display: grid;
    gap: 10px;
    padding: 0 14px 14px;
}
h2,
p,
dl,
dd {
    margin: 0;
}
h2 {
    font-size: 14px;
    color: #e8d6aa;
}
strong,
dd {
    color: #f4dc9b;
}
label {
    display: grid;
    gap: 5px;
    color: #b8cbd3;
}
select {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 8px;
    border: 1px solid transparent;
}
dl {
    display: grid;
    gap: 8px;
}
dl > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
}
dd {
    text-align: right;
    max-width: 12em;
}
.mastery-note {
    color: #adc3cd;
    font-size: 11px;
}
</style>
