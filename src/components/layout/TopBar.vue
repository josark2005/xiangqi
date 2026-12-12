<script setup lang="ts">
import { Moon, Plus, Settings, Sun } from "@lucide/vue";
import { computed } from "vue";
import { DIFFICULTIES } from "@/core/difficulty";
import { useGameStore } from "@/stores/game";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const emit = defineEmits<{ (e: "open-settings"): void; (e: "new-game"): void }>();
const game = useGameStore();
const difficultyLabel = computed(() => DIFFICULTIES[game.difficulty].label);

function toggleTheme(): void {
  game.setSettings({ theme: game.settings.theme === "dark" ? "light" : "dark" });
}
</script>

<template>
  <header
    class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/80 px-4 backdrop-blur md:h-16 md:px-6"
  >
    <div class="flex items-baseline gap-2">
      <h1 class="text-lg font-semibold tracking-[0.2em] text-ink md:text-xl">弈学</h1>
      <span class="hidden text-xs tracking-widest text-ink-muted sm:inline">中国象棋 · 人机对弈</span>
    </div>
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="mr-1 inline-flex min-h-11 items-center md:min-h-0"
        aria-label="难度设置"
        @click="emit('open-settings')"
      >
        <Badge variant="secondary" class="cursor-pointer">{{ difficultyLabel }}</Badge>
      </button>
      <Button variant="ghost" size="icon" class="max-md:size-11" aria-label="新开一局" @click="emit('new-game')">
        <Plus />
      </Button>
      <Button variant="ghost" size="icon" class="max-md:size-11" aria-label="设置" @click="emit('open-settings')">
        <Settings />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="max-md:size-11"
        :aria-label="game.settings.theme === 'dark' ? '切换浅色主题' : '切换深色主题'"
        @click="toggleTheme"
      >
        <Sun v-if="game.settings.theme === 'dark'" />
        <Moon v-else />
      </Button>
    </div>
  </header>
</template>
