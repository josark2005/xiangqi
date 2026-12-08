<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { generateLegalMoves, isInCheck, kingSquare } from "@/core/rules";
import { BLACK, colOf, pieceColor, rowOf, SQUARES, type Move } from "@/core/types";
import { useGameStore } from "@/stores/game";
import { useSound } from "@/composables/useSound";
import BoardLines from "./BoardLines.vue";
import MoveArrow from "./MoveArrow.vue";
import PieceView from "./PieceView.vue";

const game = useGameStore();
const { play } = useSound();

const squares = Array.from({ length: SQUARES }, (_, index) => index);
const boardEl = ref<HTMLElement | null>(null);
const selected = ref<number | null>(null);
const invalid = ref(false);

const flipped = computed(() => game.playerSide === BLACK);
const position = computed(() => game.currentPosition);
const interactive = computed(
  () => game.status.status === "playing" && !game.aiThinking && (!game.isReviewing || game.mode === "explore"),
);
const selectableSide = computed(() => (game.mode === "explore" ? position.value.side : game.playerSide));

const legalTargets = computed<number[]>(() => {
  if (selected.value === null) return [];
  return generateLegalMoves(position.value)
    .filter((m) => m.from === selected.value)
    .map((m) => m.to);
});

const checkedKing = computed(() => {
  const side = position.value.side;
  return isInCheck(position.value.board, side) ? kingSquare(position.value.board, side) : -1;
});

function displayRow(row: number): number {
  return flipped.value ? 9 - row : row;
}
function displayCol(col: number): number {
  return flipped.value ? 8 - col : col;
}
function left(col: number): string {
  return (displayCol(col) / 8) * 100 + "%";
}
function top(row: number): string {
  return (displayRow(row) / 9) * 100 + "%";
}
function squareLabel(sq: number): string {
  return `第${9 - rowOf(sq)}行 第${colOf(sq) + 1}列`;
}

const lastMove = computed(() => game.lastMove);

function onSquare(sq: number): void {
  if (!interactive.value) return;
  const piece = position.value.board[sq];
  if (selected.value !== null) {
    if (legalTargets.value.includes(sq)) {
      const move: Move = { from: selected.value, to: sq };
      const captured = piece !== 0;
      selected.value = null;
      if (game.playMove(move)) {
        play(captured ? "capture" : "move");
        if (isInCheck(game.currentPosition.board, game.currentPosition.side)) play("check");
      }
      return;
    }
    if (piece && pieceColor(piece) === selectableSide.value) {
      selected.value = sq;
      return;
    }
    selected.value = null;
    invalid.value = true;
    window.setTimeout(() => (invalid.value = false), 320);
    return;
  }
  if (piece && pieceColor(piece) === selectableSide.value) selected.value = sq;
}

watch(() => game.currentId, () => { selected.value = null; });
watch(
  () => game.hint,
  (hint) => {
    if (hint) selected.value = hint.move.from;
  },
  { immediate: true },
);

// FLIP animation for the moved piece
watch(
  () => game.lastMove,
  (move) => {
    if (!move || !boardEl.value) return;
    const fromEl = boardEl.value.querySelector<HTMLElement>(`[data-piece="${move.from}"]`);
    if (!fromEl) return;
    const fromRect = fromEl.getBoundingClientRect();
    void nextTick(() => {
      const toEl = boardEl.value?.querySelector<HTMLElement>(`[data-piece="${move.to}"]`);
      if (!toEl || typeof toEl.animate !== "function") return;
      const toRect = toEl.getBoundingClientRect();
      toEl.animate(
        [
          { transform: `translate(${fromRect.left - toRect.left}px, ${fromRect.top - toRect.top}px)` },
          { transform: "translate(0, 0)" },
        ],
        { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    });
  },
  { flush: "pre" },
);
</script>

<template>
  <div
    ref="boardEl"
    class="board-shell relative w-full select-none rounded-[var(--radius-card)] border bg-surface p-3 shadow-sm transition-colors md:p-4"
    :class="[
      game.mode === 'explore' ? 'border-accent' : 'border-line',
      invalid ? 'board-invalid' : '',
    ]"
    :style="{ aspectRatio: '9 / 10' }"
  >
    <div class="relative h-full w-full">
      <BoardLines class="absolute inset-0" />

      <!-- pieces + interaction layer -->
      <div class="absolute" style="inset: 5% 5.5556%; container-type: size">
        <!-- last move markers (same coordinate space as the pieces) -->
        <template v-if="lastMove">
          <div
            v-for="(sq, i) in [lastMove.from, lastMove.to]"
            :key="'last' + sq"
            class="absolute z-0 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            :class="i === 0 ? 'border-accent/35 bg-accent/10' : 'border-accent/70 bg-accent/20'"
            :style="{ left: left(colOf(sq)), top: top(rowOf(sq)), width: '12%', aspectRatio: '1' }"
          />
        </template>
        <template v-for="sq in squares" :key="'p' + sq">
          <div
            v-if="position.board[sq]"
            class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2"
            :style="{ left: left(colOf(sq)), top: top(rowOf(sq)), width: '11.2%', aspectRatio: '1' }"
          >
            <PieceView
              :data-piece="sq"
              :piece="position.board[sq]"
              :selected="selected === sq"
              :checked="checkedKing === sq"
              :last="!!lastMove && (lastMove.from === sq || lastMove.to === sq)"
            />
          </div>
        </template>

        <!-- legal move markers -->
        <div
          v-for="sq in legalTargets"
          :key="'m' + sq"
          class="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
          :style="{ left: left(colOf(sq)), top: top(rowOf(sq)), width: '11.2%', aspectRatio: '1' }"
          :data-target="sq"
        >
          <div v-if="!position.board[sq]" class="absolute left-1/2 top-1/2 size-[30%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/70" />
          <div v-else class="absolute inset-0 rounded-full border-[3px] border-accent/70" />
        </div>

        <!-- hint arrow (green) or coach recommendation (amber) -->
        <MoveArrow v-if="game.hint" :move="game.hint.move" :flipped="flipped" class="absolute inset-0 z-30" />
        <MoveArrow
          v-else-if="game.settings.coach && game.recommendation"
          :move="game.recommendation.move"
          :flipped="flipped"
          tone="coach"
          class="absolute inset-0 z-30"
        />

        <!-- tap targets -->
        <button
          v-for="sq in squares"
          :key="'b' + sq"
          type="button"
          class="absolute z-40 -translate-x-1/2 -translate-y-1/2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          :style="{ left: left(colOf(sq)), top: top(rowOf(sq)), width: '11.1%', aspectRatio: '1' }"
          :aria-label="squareLabel(sq)"
          :data-square="sq"
          @click="onSquare(sq)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.board-shell {
  width: min(100%, calc((100dvh - 15rem) * 9 / 10), 34rem);
  margin-inline: auto;
  touch-action: manipulation;
}
.board-invalid {
  animation: board-shake 0.32s ease;
}
@keyframes board-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-4px); }
  50% { transform: translateX(4px); }
  75% { transform: translateX(-2px); }
}
</style>
