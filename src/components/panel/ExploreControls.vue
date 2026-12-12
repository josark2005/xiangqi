<script setup lang="ts">
import { ArrowLeft, ArrowRight, Check, CornerUpLeft, X } from "@lucide/vue";
import { useGameStore } from "@/stores/game";
import { Button } from "@/components/ui/button";

const game = useGameStore();
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between">
      <span class="text-xs font-medium text-brand">推演中 · 双方可自由走子</span>
      <button
        type="button"
        class="rounded-md p-1 text-ink-muted hover:text-ink"
        aria-label="退出推演"
        @click="game.exitExplore()"
      >
        <X class="size-4" />
      </button>
    </div>
    <div class="grid grid-cols-2 gap-1.5">
      <Button variant="outline" size="sm" class="h-9 gap-1 text-xs" @click="game.goBack()">
        <ArrowLeft class="size-3.5" />上一步
      </Button>
      <Button variant="outline" size="sm" class="h-9 gap-1 text-xs" @click="game.goForward()">
        下一步<ArrowRight class="size-3.5" />
      </Button>
      <Button variant="outline" size="sm" class="h-9 gap-1 text-xs" @click="game.exitExplore()">
        <CornerUpLeft class="size-3.5" />回到对局
      </Button>
      <Button size="sm" class="h-9 gap-1 text-xs" @click="game.adoptVariation()">
        <Check class="size-3.5" />采用变化
      </Button>
    </div>
  </div>
</template>
