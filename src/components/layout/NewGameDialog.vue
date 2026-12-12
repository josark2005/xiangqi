<script setup lang="ts">
import { ref } from "vue";
import { DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from "@/core/difficulty";
import { BLACK, RED } from "@/core/types";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: "update:open", v: boolean): void }>();
const game = useGameStore();
const side = ref<"red" | "black">("red");

function start(): void {
  game.setDifficulty(game.difficulty);
  game.newGame(side.value === "red" ? RED : BLACK);
  emit("update:open", false);
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="max-w-sm">
      <DialogHeader>
        <DialogTitle>新开一局</DialogTitle>
        <DialogDescription>选择执子与难度，红方先行。</DialogDescription>
      </DialogHeader>
      <div class="flex flex-col gap-5 py-2">
        <section class="flex flex-col gap-2">
          <span id="side-label" class="text-xs font-medium text-ink-muted">执子</span>
          <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="side-label">
            <button
              type="button"
              role="radio"
              :aria-checked="side === 'red'"
              class="rounded-xl border px-3 py-3 text-sm transition-colors"
              :class="
                side === 'red' ? 'border-cinnabar bg-cinnabar/5 text-cinnabar' : 'border-line text-ink hover:bg-raised'
              "
              @click="side = 'red'"
            >
              执红 · 先行
            </button>
            <button
              type="button"
              role="radio"
              :aria-checked="side === 'black'"
              class="rounded-xl border px-3 py-3 text-sm transition-colors"
              :class="side === 'black' ? 'border-ink bg-ink/5' : 'border-line text-ink hover:bg-raised'"
              @click="side = 'black'"
            >
              执黑 · 后行
            </button>
          </div>
        </section>
        <section class="flex flex-col gap-2">
          <span class="text-xs font-medium text-ink-muted">AI 难度</span>
          <Select :model-value="game.difficulty" @update:model-value="game.setDifficulty($event as DifficultyId)">
            <SelectTrigger class="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="id in DIFFICULTY_ORDER" :key="id" :value="id">{{ DIFFICULTIES[id].label }}</SelectItem>
            </SelectContent>
          </Select>
        </section>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="emit('update:open', false)">取消</Button>
        <Button @click="start">开始对局</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
