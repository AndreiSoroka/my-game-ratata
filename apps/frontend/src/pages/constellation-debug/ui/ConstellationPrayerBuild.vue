<script setup lang="ts">
import type { PrayerBuildResult } from '../model/constellationPrayerBuild'

defineProps<{ result: PrayerBuildResult; passive: boolean }>()
import { tGame } from '@/shared/lib/i18n'
</script>
<template>
    <section
        class="prayer-build"
        data-testid="debug-prayer-build"
        :aria-label="
            passive
                ? tGame('game.constellationDebug.skillEffect')
                : tGame('game.constellationDebug.prayerResult')
        "
        aria-live="polite"
    >
        <h4>
            {{
                passive
                    ? tGame('game.constellationDebug.skillEffect')
                    : tGame('game.constellationDebug.prayerResult')
            }}
        </h4>
        <p v-if="!result.available" data-testid="debug-prayer-unavailable">
            {{
                passive
                    ? tGame('game.constellationDebug.excludedSkill')
                    : tGame('game.constellationDebug.excludedPrayer')
            }}
        </p>
        <template v-if="result.available || passive">
            <ul v-if="result.effects.length" data-testid="debug-prayer-build-effects">
                <li v-for="effect in result.effects" :key="effect">{{ effect }}</li>
            </ul>
            <dl data-testid="debug-prayer-build-metrics">
                <div
                    v-for="metric in result.metrics"
                    :key="metric.label"
                    :data-build-metric="metric.label"
                >
                    <dt>{{ metric.label }}</dt>
                    <dd>{{ metric.value }}</dd>
                </div>
            </dl>
        </template>
    </section>
</template>
<style scoped>
.prayer-build {
    display: grid;
    gap: 12px;
}
h4,
p,
ul,
dl,
dd {
    margin: 0;
}
h4 {
    color: #e8d6aa;
    font-size: 14px;
}
ul {
    display: grid;
    gap: 5px;
    padding-left: 18px;
    color: #c6dadf;
}
dl {
    display: grid;
    gap: 8px;
}
dl > div {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    padding-bottom: 7px;
    border-bottom: 1px solid #345565;
}
dt {
    color: #adc3cd;
}
dd {
    max-width: 10em;
    overflow-wrap: anywhere;
    text-align: right;
    color: #f4dc9b;
    font-variant-numeric: tabular-nums;
}
</style>
