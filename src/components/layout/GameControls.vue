<script setup lang="ts">
import { Flag, GitFork, Lightbulb, RotateCcw, Undo2 } from "@lucide/vue";
import { useGameStore } from "@/stores/game";
import { Button } from "@/components/ui/button";

defineProps<{ hintLoading?: boolean }>();
const emit = defineEmits<{ (e: "hint"): void; (e: "new-game"): void }>();
const game = useGameStore();
</script>

<template>
  <div class="grid grid-cols-4 gap-1.5">
    <Button
      variant="outline"
      size="sm"
      class="h-10 flex-col gap-0.5 text-[11px]"
      :disabled="game.currentId === game.rootId"
      @click="game.undo()"
    >
      <Undo2 class="size-4" />悔棋
    </Button>
    <Button
      variant="outline"
      size="sm"
      class="h-10 flex-col gap-0.5 text-[11px]"
      :disabled="hintLoading || game.aiThinking"
      @click="emit('hint')"
    >
      <Lightbulb class="size-4" />{{ hintLoading ? "思考" : "提示" }}
    </Button>
    <Button variant="outline" size="sm" class="h-10 flex-col gap-0.5 text-[11px]" @click="game.enterExplore()">
      <GitFork class="size-4" />推演
    </Button>
    <Button variant="outline" size="sm" class="h-10 flex-col gap-0.5 text-[11px]" @click="emit('new-game')">
      <RotateCcw class="size-4" />重开
    </Button>
    <Button
      variant="ghost"
      size="sm"
      class="col-span-4 h-10 gap-1.5 text-[11px] text-ink-muted"
      :disabled="game.status.status !== 'playing'"
      @click="game.resign()"
    >
      <Flag class="size-3.5" />认输
    </Button>
  </div>
</template>
