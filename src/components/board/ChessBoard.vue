<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { generateLegalMoves, isInCheck, kingSquare } from "@/core/rules";
import { PIECE_NAMES } from "@/core/notation";
import { BLACK, COLS, RED, colOf, pieceColor, pieceType, rowOf, SQUARES, type Color, type Move } from "@/core/types";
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
const activeSquare = ref<number | null>(null);
let invalidTimer: number | undefined;

const flipped = computed(() => game.playerSide === BLACK);
const position = computed(() => game.currentPosition);
const interactive = computed(
  () =>
    game.status.status === "playing" &&
    !game.aiThinking &&
    (!game.isReviewing || game.mode === "explore") &&
    (game.mode === "explore" || game.currentSide === game.playerSide),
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

const lastMove = computed(() => game.lastMove);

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

function colorName(color: Color): string {
  return color === RED ? "红" : "黑";
}
function sideName(color: Color): string {
  return color === RED ? "红方" : "黑方";
}

/** Accessible name for one intersection: piece + colour, coordinates and current state. */
function squareLabel(sq: number): string {
  const piece = position.value.board[sq];
  const parts: string[] = [];
  if (piece) {
    const color = pieceColor(piece);
    parts.push(colorName(color) + PIECE_NAMES[color][pieceType(piece)]);
  }
  parts.push(`第${10 - rowOf(sq)}行第${colOf(sq) + 1}列`);
  if (selected.value === sq) parts.push("已选中");
  else if (legalTargets.value.includes(sq)) parts.push(piece ? "可吃" : "可移动");
  else if (checkedKing.value === sq) parts.push("被将军");
  return parts.join("，");
}

/** Single tab stop for the whole board (roving tabindex). */
const rovingSquare = computed(() => {
  if (activeSquare.value !== null) return activeSquare.value;
  for (let sq = 0; sq < SQUARES; sq++) {
    const piece = position.value.board[sq];
    if (piece && pieceColor(piece) === selectableSide.value) return sq;
  }
  return 0;
});
function tabindexFor(sq: number): number {
  if (!interactive.value) return -1;
  return sq === rovingSquare.value ? 0 : -1;
}

/** Live region copy: turn, check, AI thinking and the game result. */
const statusText = computed(() => {
  const state = game.status;
  if (state.status === "checkmate") return `对局结束，${sideName(state.winner ?? game.currentSide)}胜（将死）`;
  if (state.status === "stalemate") return `对局结束，${sideName(state.winner ?? game.currentSide)}胜（困毙）`;
  if (state.status === "perpetual-check") return `对局结束，${sideName(state.winner ?? game.currentSide)}胜（长将）`;
  if (state.status === "draw") return "对局结束，和棋";
  const parts = [`轮到${sideName(game.currentSide)}行棋`];
  if (game.inCheck) parts.push("将军");
  if (game.aiThinking) parts.push("AI 思考中");
  return parts.join("，");
});

function flashInvalid(): void {
  invalid.value = true;
  if (invalidTimer !== undefined) window.clearTimeout(invalidTimer);
  invalidTimer = window.setTimeout(() => {
    invalid.value = false;
    invalidTimer = undefined;
  }, 320);
}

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
    flashInvalid();
    return;
  }
  if (piece && pieceColor(piece) === selectableSide.value) selected.value = sq;
}

function onSquareClick(sq: number): void {
  activeSquare.value = sq;
  onSquare(sq);
}

function onSquareFocus(sq: number): void {
  activeSquare.value = sq;
}

function onKeydown(sq: number, event: KeyboardEvent): void {
  if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
    event.preventDefault();
    activeSquare.value = sq;
    onSquare(sq);
    return;
  }
  const deltas: Record<string, [number, number]> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
  };
  const delta = deltas[event.key];
  if (!delta) return;
  event.preventDefault();
  const stepRow = flipped.value ? -delta[0] : delta[0];
  const stepCol = flipped.value ? -delta[1] : delta[1];
  const row = Math.min(9, Math.max(0, rowOf(sq) + stepRow));
  const col = Math.min(COLS - 1, Math.max(0, colOf(sq) + stepCol));
  const next = row * COLS + col;
  activeSquare.value = next;
  void nextTick(() => {
    boardEl.value?.querySelector<HTMLElement>(`[data-square="${next}"]`)?.focus();
  });
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

watch(
  () => game.currentId,
  () => {
    selected.value = null;
  },
);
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
    if (!move || !boardEl.value || prefersReducedMotion()) return;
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

onBeforeUnmount(() => {
  if (invalidTimer !== undefined) {
    window.clearTimeout(invalidTimer);
    invalidTimer = undefined;
  }
});
</script>

<template>
  <div
    ref="boardEl"
    class="board-shell relative w-full select-none rounded-[var(--radius-card)] border bg-surface p-3 shadow-sm transition-colors md:p-4"
    :class="[game.mode === 'explore' ? 'border-brand' : 'border-line', invalid ? 'board-invalid' : '']"
    :style="{ aspectRatio: '9 / 10' }"
  >
    <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ statusText }}</p>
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
            :class="i === 0 ? 'border-brand/35 bg-brand/10' : 'border-brand/70 bg-brand/20'"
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
          <div
            v-if="!position.board[sq]"
            class="absolute left-1/2 top-1/2 size-[30%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/70"
          />
          <div v-else class="absolute inset-0 rounded-full border-[3px] border-brand/70" />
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

        <!-- tap targets: one full board cell each, so they stay >= 44px on small screens -->
        <button
          v-for="sq in squares"
          :key="'b' + sq"
          type="button"
          class="absolute z-40 -translate-x-1/2 -translate-y-1/2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          :style="{
            left: left(colOf(sq)),
            top: top(rowOf(sq)),
            width: '12.4%',
            height: '11.1%',
            minWidth: '44px',
            minHeight: '44px',
          }"
          :aria-label="squareLabel(sq)"
          :aria-pressed="selected === sq"
          :aria-disabled="!interactive"
          :tabindex="tabindexFor(sq)"
          :data-square="sq"
          @click="onSquareClick(sq)"
          @keydown="onKeydown(sq, $event)"
          @focus="onSquareFocus(sq)"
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
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-4px);
  }
  50% {
    transform: translateX(4px);
  }
  75% {
    transform: translateX(-2px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .board-invalid {
    animation: none;
  }
}
</style>
