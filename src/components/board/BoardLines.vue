<template>
  <svg
    viewBox="0 0 900 1000"
    class="h-full w-full text-line"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <!-- outer frame -->
    <rect x="50" y="50" width="800" height="900" rx="6" />
    <!-- inner frame -->
    <rect x="58" y="58" width="784" height="884" rx="4" stroke-width="1.2" opacity="0.55" />
    <!-- horizontal lines -->
    <line
      v-for="row in 8"
      :key="'h' + row"
      x1="58"
      :y1="50 + row * 100"
      x2="842"
      :y2="50 + row * 100"
      stroke-width="1.4"
    />
    <!-- vertical lines (broken at the river) -->
    <template v-for="col in 7" :key="'v' + col">
      <line :x1="50 + col * 100" y1="58" :x2="50 + col * 100" y2="442" stroke-width="1.4" />
      <line :x1="50 + col * 100" y1="558" :x2="50 + col * 100" y2="942" stroke-width="1.4" />
    </template>
    <!-- palaces -->
    <line x1="350" y1="50" x2="550" y2="250" stroke-width="1.4" />
    <line x1="550" y1="50" x2="350" y2="250" stroke-width="1.4" />
    <line x1="350" y1="750" x2="550" y2="950" stroke-width="1.4" />
    <line x1="550" y1="750" x2="350" y2="950" stroke-width="1.4" />
    <!-- river text -->
    <text
      x="230"
      y="512"
      text-anchor="middle"
      class="river-text"
      stroke="none"
      fill="currentColor"
      font-size="44"
      letter-spacing="14"
    >
      楚 河
    </text>
    <text
      x="670"
      y="512"
      text-anchor="middle"
      class="river-text"
      stroke="none"
      fill="currentColor"
      font-size="44"
      letter-spacing="14"
    >
      汉 界
    </text>
    <!-- cannon / pawn position marks -->
    <g v-for="mark in marks" :key="mark.key" stroke-width="1.6">
      <template v-for="(corner, i) in corners(mark.col, mark.row)" :key="i">
        <path :d="corner" />
      </template>
    </g>
  </svg>
</template>

<script setup lang="ts">
const marks = [
  { row: 2, col: 1 },
  { row: 2, col: 7 },
  { row: 7, col: 1 },
  { row: 7, col: 7 },
  { row: 3, col: 0 },
  { row: 3, col: 2 },
  { row: 3, col: 4 },
  { row: 3, col: 6 },
  { row: 3, col: 8 },
  { row: 6, col: 0 },
  { row: 6, col: 2 },
  { row: 6, col: 4 },
  { row: 6, col: 6 },
  { row: 6, col: 8 },
].map((m) => ({ ...m, key: m.row + "-" + m.col }));

const OFFSET = 10;
const LEN = 14;

function corners(col: number, row: number): string[] {
  const x = 50 + col * 100;
  const y = 50 + row * 100;
  const paths: string[] = [];
  for (const sx of col === 0 ? [1] : col === 8 ? [-1] : [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x0 = x + sx * OFFSET;
      const y0 = y + sy * OFFSET;
      paths.push(`M${x0} ${y0 + sy * LEN}L${x0} ${y0}L${x0 + sx * LEN} ${y0}`);
    }
  }
  return paths;
}
</script>

<style scoped>
.river-text {
  font-family: var(--font-piece);
  opacity: 0.55;
}
</style>
