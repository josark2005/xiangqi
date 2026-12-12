<script setup lang="ts">
import { computed } from "vue";
import { formatScore } from "@/lib/score";
import { useGameStore } from "@/stores/game";

const game = useGameStore();

const score = computed(() => game.evalScore ?? 0);
const analyzed = computed(() => game.evalScore !== null);
const atRoot = computed(() => game.currentId === game.rootId);
const over = computed(() => game.status.status !== "playing");
const redShare = computed(() => {
  const clamped = Math.max(-1500, Math.min(1500, score.value));
  return 50 + 50 * Math.tanh(clamped / 700);
});
const redPercent = computed(() => Math.round(redShare.value));
const scoreText = computed(() => {
  if (over.value) return "终局";
  if (!analyzed.value) return atRoot.value ? "先行" : "分析中…";
  return formatScore(score.value);
});
const verdict = computed(() => {
  if (!analyzed.value) return atRoot.value ? "红方先行" : "引擎分析中";
  if (score.value > 30) return "红方占优";
  if (score.value < -30) return "黑方占优";
  return "双方均势";
});
const statusText = computed(() => {
  const s = game.status;
  if (s.status === "checkmate") return s.winner === 0 ? "红方胜" : "黑方胜";
  if (s.status === "stalemate") return s.winner === 0 ? "红方胜（困毙）" : "黑方胜（困毙）";
  if (s.status === "draw") return "和棋";
  if (s.status === "perpetual-check") return s.winner === 0 ? "红方胜（长将判负）" : "黑方胜（长将判负）";
  if (game.inCheck) return "将军！";
  return verdict.value;
});
const meterText = computed(() => (analyzed.value ? `${statusText.value}，${scoreText.value}` : statusText.value));
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div
      class="relative h-2.5 w-full overflow-hidden rounded-full bg-ink/80"
      role="meter"
      aria-label="局面评分（红方优势比例）"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="redPercent"
      :aria-valuetext="meterText"
    >
      <div
        class="absolute inset-y-0 left-0 rounded-full bg-cinnabar transition-[width] duration-500 ease-[var(--ease-out)]"
        :style="{ width: redShare + '%' }"
      />
    </div>
    <div class="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
      <span class="flex min-w-0 items-center gap-1">
        <span v-if="game.inCheck" class="size-1.5 shrink-0 rounded-full bg-bad" aria-hidden="true" />
        <span class="truncate">{{ statusText }}</span>
      </span>
      <span class="shrink-0 tabular-nums">{{ scoreText }}</span>
    </div>
  </div>
</template>
