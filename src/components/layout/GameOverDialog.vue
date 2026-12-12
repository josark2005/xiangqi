<script setup lang="ts">
import { computed } from "vue";
import { useGameStore } from "@/stores/game";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: "update:open", v: boolean): void; (e: "new-game"): void; (e: "review"): void }>();
const game = useGameStore();

const title = computed(() => {
  const status = game.status;
  if (status.winner !== undefined) return status.winner === 0 ? "红方胜" : "黑方胜";
  return "和棋";
});
const detail = computed(() => {
  const status = game.status;
  if (game.resignedBy !== null) return game.resignedBy === 0 ? "红方认输，黑方获胜。" : "黑方认输，红方获胜。";
  if (status.status === "checkmate") return "将死，胜负已分。";
  if (status.status === "stalemate") return "一方无子可走（困毙），判负。";
  if (status.status === "perpetual-check") return "长将违规，判负。";
  if (status.status === "draw") return "三次重复局面，判和。";
  return "";
});
const won = computed(() => game.status.winner !== undefined && game.status.winner === game.playerSide);

interface Tally {
  good: number;
  inaccuracy: number;
  bad: number;
}
const summary = computed<{ red: Tally; black: Tally } | null>(() => {
  const tally = () => ({ good: 0, inaccuracy: 0, bad: 0 });
  const result = { red: tally(), black: tally() };
  let graded = 0;
  for (const node of game.mainlineNodes) {
    if (!node.coach || !node.parentId) continue;
    const mover = game.nodes[node.parentId]?.position.side;
    if (mover === undefined) continue;
    const bucket = mover === 0 ? result.red : result.black;
    if (node.coach.grade === "brilliant" || node.coach.grade === "good") bucket.good++;
    else if (node.coach.grade === "inaccuracy") bucket.inaccuracy++;
    else bucket.bad++;
    graded++;
  }
  return graded > 0 ? result : null;
});
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="max-w-sm text-center">
      <DialogHeader>
        <DialogTitle class="text-xl">{{ title }}</DialogTitle>
        <DialogDescription>{{ detail }}</DialogDescription>
      </DialogHeader>
      <p class="py-2 text-sm text-ink-muted">
        {{
          won ? "恭喜，你赢下了这盘棋。" : game.status.status === "draw" ? "势均力敌。" : "胜败乃兵家常事，再来一局。"
        }}
      </p>
      <div v-if="summary" class="flex flex-col gap-1 rounded-xl bg-raised/60 p-3 text-left text-[11px] text-ink-muted">
        <span class="text-xs font-medium text-ink">本局复盘</span>
        <span>红方 · 好棋 {{ summary.red.good }} · 一般 {{ summary.red.inaccuracy }} · 失误 {{ summary.red.bad }}</span>
        <span
          >黑方 · 好棋 {{ summary.black.good }} · 一般 {{ summary.black.inaccuracy }} · 失误
          {{ summary.black.bad }}</span
        >
        <span>点击「复盘」后在记录中逐手查看。</span>
      </div>
      <DialogFooter class="justify-center gap-2">
        <Button variant="outline" @click="emit('review')">复盘</Button>
        <Button @click="emit('new-game')">再来一局</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
