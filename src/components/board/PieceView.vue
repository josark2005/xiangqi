<script setup lang="ts">
import { computed } from "vue";
import { PIECE_NAMES } from "@/core/notation";
import { RED, pieceColor, pieceType } from "@/core/types";

const props = defineProps<{
  piece: number;
  selected?: boolean;
  checked?: boolean;
  last?: boolean;
  dimmed?: boolean;
}>();

const red = computed(() => pieceColor(props.piece) === RED);
const glyph = computed(() => PIECE_NAMES[pieceColor(props.piece)][pieceType(props.piece)]);
</script>

<template>
  <div
    class="piece"
    :class="{
      'piece-red': red,
      'piece-black': !red,
      'piece-selected': selected,
      'piece-checked': checked,
      'piece-last': last,
      'piece-dimmed': dimmed,
    }"
    :data-checked="checked || undefined"
  >
    <span class="glyph" aria-hidden="true">{{ glyph }}</span>
  </div>
</template>

<style scoped>
.piece {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  background: radial-gradient(circle at 32% 26%, #fffdf6 0%, #f3ecdc 58%, #e4d9c2 100%);
  box-shadow:
    0 1px 2px rgb(0 0 0 / 0.22),
    0 3px 6px rgb(0 0 0 / 0.08),
    inset 0 1px 1px rgb(255 255 255 / 0.8),
    inset 0 -1px 2px rgb(0 0 0 / 0.08);
  border: max(1px, 0.09em) solid currentColor;
  transition:
    transform var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) ease;
  will-change: transform;
  font-family: var(--font-piece);
  font-size: 6.4cqw;
  line-height: 1;
}
.glyph {
  transform: translateY(-0.02em);
}
.piece-red {
  color: var(--cinnabar);
}
.piece-black {
  color: var(--ink);
}
.piece-selected {
  transform: scale(1.08);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--brand) 55%, transparent),
    0 4px 10px rgb(0 0 0 / 0.25),
    inset 0 1px 1px rgb(255 255 255 / 0.8);
}
.piece-checked {
  animation: check-pulse 1.2s ease-in-out infinite;
}
.piece-last {
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--brand) 35%, transparent),
    0 1px 2px rgb(0 0 0 / 0.22),
    inset 0 1px 1px rgb(255 255 255 / 0.8);
}
.piece-dimmed {
  opacity: 0.6;
}
@keyframes check-pulse {
  0%,
  100% {
    box-shadow:
      0 0 0 2px color-mix(in srgb, var(--bad) 30%, transparent),
      0 1px 2px rgb(0 0 0 / 0.22);
  }
  50% {
    box-shadow:
      0 0 0 6px color-mix(in srgb, var(--bad) 45%, transparent),
      0 2px 8px rgb(0 0 0 / 0.3);
  }
}
@media (prefers-reduced-motion: reduce) {
  .piece {
    transition: none;
  }
  .piece-checked {
    animation: none;
  }
}
[data-theme="dark"] .piece {
  background: radial-gradient(circle at 32% 26%, #4a453c 0%, #3a352d 58%, #2b2721 100%);
}
</style>
