<script setup lang="ts">
import { computed } from "vue";
import { Sparkles } from "@lucide/vue";
import { COACH_GRADES } from "@/lib/grades";
import { formatForMover } from "@/lib/score";
import { useGameStore } from "@/stores/game";

const game = useGameStore();
const shown = computed(() => game.hint ?? game.recommendation);
const atRoot = computed(() => game.currentId === game.rootId);
const over = computed(() => game.status.status !== "playing");
const grade = computed(() => (game.coach ? COACH_GRADES[game.coach.grade] : null));
const scoreLabel = computed(() => (shown.value ? formatForMover(shown.value.score, game.currentSide) : ""));
</script>

<template>
  <div
    v-if="game.settings.coach"
    class="w-full max-w-[34rem] rounded-[var(--radius-card)] border border-line bg-surface p-3 shadow-sm"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.2em] text-ink-muted">
        <Sparkles class="size-3.5 text-brand" />教练
      </span>
      <span
        v-if="game.coach && grade"
        class="rounded-full px-2 py-0.5 text-[10px] font-medium"
        :class="grade.className"
      >
        上一步 {{ grade.label }}
      </span>
    </div>

    <div v-if="shown" class="mt-1.5">
      <p class="flex items-baseline gap-2 text-sm text-ink">
        <span class="text-xs text-ink-muted">推荐</span>
        <span class="font-piece text-lg leading-6">{{ shown.notation }}</span>
        <span class="text-[11px] tabular-nums text-ink-muted">{{ scoreLabel }}</span>
      </p>
      <ul class="mt-1 flex flex-col gap-0.5 text-[11px] leading-4 text-ink-muted">
        <li v-for="(reason, i) in shown.reasons.slice(0, 2)" :key="i" class="flex gap-1.5">
          <span class="mt-[6px] size-1 shrink-0 rounded-full bg-brand" />
          <span>{{ reason }}</span>
        </li>
      </ul>
    </div>
    <p v-else-if="over" class="mt-1.5 text-[11px] text-ink-muted">对局结束。可在「记录」里逐手复盘，每步都有评级。</p>
    <p v-else-if="atRoot" class="mt-1.5 text-[11px] text-ink-muted">开局阶段：先出子、控中路，红方先行。</p>
    <p v-else class="mt-1.5 text-[11px] text-ink-muted">正在分析当前局面…</p>
  </div>
</template>
