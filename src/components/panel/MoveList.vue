<script setup lang="ts">
import { computed, ref } from "vue";
import { GitFork } from "@lucide/vue";
import { toCoordinateNotation } from "@/core/notation";
import { COACH_GRADES } from "@/lib/grades";
import { useGameStore, type CoachNote, type TreeNode } from "@/stores/game";
import { Button } from "@/components/ui/button";

const game = useGameStore();
const copied = ref(false);

const rows = computed(() => game.mainlineNodes.slice(1));

function gradeDot(note: CoachNote): string {
  if (note.grade === "brilliant" || note.grade === "good") return "bg-good";
  if (note.grade === "inaccuracy") return "bg-raised";
  return "bg-bad";
}

async function copyNotation(): Promise<void> {
  const text = rows.value
    .map((node) => (node.move ? toCoordinateNotation(node.move) : ""))
    .filter(Boolean)
    .join(" ");
  try {
    await navigator.clipboard.writeText(text);
    copied.value = true;
    window.setTimeout(() => (copied.value = false), 1500);
  } catch {
    /* clipboard unavailable */
  }
}

function label(node: TreeNode): string {
  if (game.settings.notation === "chinese") return node.notation ?? "";
  return node.move ? toCoordinateNotation(node.move) : "";
}

function exploreFrom(id: string): void {
  game.goToNode(id);
  game.enterExplore();
}

function toggleNotation(): void {
  game.setSettings({ notation: game.settings.notation === "chinese" ? "coordinate" : "chinese" });
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-2">
    <div class="flex items-center justify-between">
      <h3 class="text-sm font-medium text-ink">对局记录</h3>
      <div class="flex items-center gap-1">
        <Button v-if="game.isReviewing" variant="ghost" size="sm" @click="game.goToTip">返回当前局面</Button>
        <Button v-if="rows.length" variant="ghost" size="sm" @click="copyNotation">{{
          copied ? "已复制" : "复制"
        }}</Button>
        <Button variant="ghost" size="sm" @click="toggleNotation">
          {{ game.settings.notation === "chinese" ? "中文记谱" : "坐标记谱" }}
        </Button>
      </div>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 [scrollbar-width:thin]">
      <ol class="flex flex-col gap-0.5">
        <li v-for="(node, i) in rows" :key="node.id" class="flex items-center gap-1">
          <button
            type="button"
            class="flex flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors"
            :class="game.currentId === node.id ? 'bg-brand/10 text-brand' : 'text-ink hover:bg-raised'"
            @click="game.goToNode(node.id)"
          >
            <span class="w-6 text-right text-[11px] tabular-nums text-ink-muted">{{ i + 1 }}.</span>
            <span class="font-piece">{{ label(node) }}</span>
            <span
              v-if="node.coach"
              class="size-1.5 shrink-0 rounded-full"
              :class="gradeDot(node.coach)"
              role="img"
              :aria-label="`着法评级：${COACH_GRADES[node.coach.grade].label}`"
              :title="COACH_GRADES[node.coach.grade].label"
            />
            <span
              v-if="node.children.length > 1"
              class="ml-auto text-[10px] text-ink-muted"
              :title="`另有 ${node.children.length - 1} 个分支变化`"
              >+{{ node.children.length - 1 }}</span
            >
          </button>
          <button
            v-if="game.currentId === node.id"
            type="button"
            class="rounded-md p-1.5 text-ink-muted transition-colors hover:text-brand"
            title="从此局面推演"
            aria-label="从此局面推演"
            @click="exploreFrom(node.id)"
          >
            <GitFork class="size-3.5" />
          </button>
        </li>
      </ol>
      <p v-if="!rows.length" class="px-2 py-8 text-center text-xs text-ink-muted">尚无着法 · 红方先行</p>
    </div>
  </div>
</template>
