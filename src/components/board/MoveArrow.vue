<script setup lang="ts">
import { computed } from "vue";
import { colOf, rowOf, type Move } from "@/core/types";

const props = defineProps<{ move: Move; flipped?: boolean; tone?: "hint" | "coach" }>();

const color = computed(() => (props.tone === "coach" ? "var(--coach)" : "var(--brand)"));
const markerId = computed(() => (props.tone === "coach" ? "coach-arrow" : "hint-arrow"));

function point(sq: number) {
  const row = props.flipped ? 9 - rowOf(sq) : rowOf(sq);
  const col = props.flipped ? 8 - colOf(sq) : colOf(sq);
  return { x: 50 + col * 100, y: 50 + row * 100 };
}

const geometry = computed(() => {
  const from = point(props.move.from);
  const to = point(props.move.to);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const startGap = Math.min(46, len * 0.3);
  const endGap = Math.min(54, len * 0.34);
  return {
    from,
    to,
    start: { x: from.x + ux * startGap, y: from.y + uy * startGap },
    end: { x: to.x - ux * endGap, y: to.y - uy * endGap },
    // adjacent pieces leave no room for a readable shaft: rely on the rings instead
    tooShort: len < 180,
  };
});
</script>

<template>
  <svg
    viewBox="50 50 800 900"
    class="pointer-events-none h-full w-full overflow-visible"
    aria-hidden="true"
    :data-arrow="tone ?? 'hint'"
  >
    <defs>
      <marker
        :id="markerId"
        viewBox="0 0 10 10"
        refX="7.5"
        refY="5"
        markerWidth="3.4"
        markerHeight="3.4"
        orient="auto-start-reverse"
      >
        <path d="M 0 0 L 10 5 L 0 10 z" :fill="color" />
      </marker>
    </defs>
    <!-- source marker -->
    <circle
      :cx="geometry.from.x"
      :cy="geometry.from.y"
      r="43"
      fill="none"
      :stroke="color"
      stroke-width="5"
      stroke-dasharray="10 7"
      opacity="0.9"
    />
    <!-- destination marker -->
    <circle
      :cx="geometry.to.x"
      :cy="geometry.to.y"
      r="43"
      class="target-ring"
      fill="none"
      :stroke="color"
      stroke-width="5"
    />
    <line
      v-if="!geometry.tooShort"
      :x1="geometry.start.x"
      :y1="geometry.start.y"
      :x2="geometry.end.x"
      :y2="geometry.end.y"
      :stroke="color"
      stroke-width="11"
      stroke-linecap="round"
      opacity="0.85"
      :marker-end="`url(#${markerId})`"
    />
  </svg>
</template>

<style scoped>
.target-ring {
  animation: ring-pulse 1.4s ease-in-out infinite;
}
@keyframes ring-pulse {
  0%,
  100% {
    opacity: 0.95;
  }
  50% {
    opacity: 0.4;
  }
}
@media (prefers-reduced-motion: reduce) {
  .target-ring {
    animation: none;
  }
}
</style>
