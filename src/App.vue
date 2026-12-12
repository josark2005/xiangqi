<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { BookOpen, GitFork, Lightbulb, Undo2 } from "@lucide/vue";
import ChessBoard from "@/components/board/ChessBoard.vue";
import TopBar from "@/components/layout/TopBar.vue";
import GameControls from "@/components/layout/GameControls.vue";
import ExploreControls from "@/components/panel/ExploreControls.vue";
import EvalBar from "@/components/panel/EvalBar.vue";
import MoveList from "@/components/panel/MoveList.vue";
import AnalysisPanel from "@/components/panel/AnalysisPanel.vue";
import CoachBanner from "@/components/panel/CoachBanner.vue";
import SettingsSheet from "@/components/layout/SettingsSheet.vue";
import NewGameDialog from "@/components/layout/NewGameDialog.vue";
import GameOverDialog from "@/components/layout/GameOverDialog.vue";
import { useEngineBridge } from "@/composables/useEngine";
import { useSound } from "@/composables/useSound";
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
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const game = useGameStore();
const { hint, analysisLabel } = useEngineBridge();
const { play } = useSound();

const tab = ref("moves");
const settingsOpen = ref(false);
const newGameOpen = ref(false);
const movesOpen = ref(false);
const resumeOpen = ref(false);
const gameOverOpen = ref(false);
const hintLoading = ref(false);

async function onHint(): Promise<void> {
  hintLoading.value = true;
  try {
    await hint();
  } finally {
    hintLoading.value = false;
  }
}

function resumeSaved(): void {
  if (game.restore()) {
    resumeOpen.value = false;
    void game.maybeRequestAi();
  }
}

function discardSaved(): void {
  game.clearSaved();
  game.newGame();
  resumeOpen.value = false;
}

function applyTheme(theme: "light" | "dark"): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#171512" : "#f6f2ea");
}

function openReview(): void {
  gameOverOpen.value = false;
  tab.value = "moves";
  if (!window.matchMedia?.("(min-width: 48rem)").matches) movesOpen.value = true;
}

onMounted(() => {
  // index.html already resolved the saved theme before paint; adopt it instead
  // of flashing back to the store default
  const prePainted = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  if (game.settings.theme !== prePainted) game.setSettings({ theme: prePainted });
  else applyTheme(game.settings.theme);
  if (game.hasSavedGame()) resumeOpen.value = true;
});

watch(
  () => game.settings.theme,
  (theme) => {
    applyTheme(theme);
  },
);

watch(
  () => game.status.status,
  (status, previous) => {
    // only announce a real transition at the live position, never while reviewing
    if (previous === "playing" && status !== "playing" && game.mode === "game" && !game.isReviewing) {
      gameOverOpen.value = true;
      play("end");
    }
  },
);
</script>

<template>
  <div class="app-shell flex h-full flex-col bg-page text-ink">
    <TopBar @open-settings="settingsOpen = true" @new-game="newGameOpen = true" />

    <main
      class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3 md:flex-row md:gap-5 md:p-4 max-md:landscape:flex-row"
    >
      <section
        class="app-board flex min-h-0 flex-1 flex-col items-center justify-end gap-2 pb-2 md:min-w-0 md:justify-center md:pb-0 max-md:landscape:justify-center max-md:landscape:pb-0"
      >
        <CoachBanner class="mb-auto md:hidden max-md:landscape:hidden" />
        <ChessBoard />
      </section>

      <div
        class="w-full max-w-[34rem] shrink-0 md:hidden max-md:landscape:w-[42%] max-md:landscape:max-w-[20rem] max-md:landscape:self-center"
      >
        <EvalBar />
        <ExploreControls v-if="game.mode === 'explore'" class="mt-2" />
        <div v-else class="mt-2 grid grid-cols-4 gap-1.5">
          <Button
            variant="outline"
            size="sm"
            class="h-11 flex-col gap-0.5 text-[11px]"
            :disabled="game.currentId === game.rootId"
            @click="game.undo()"
          >
            <Undo2 class="size-4" />悔棋
          </Button>
          <Button
            variant="outline"
            size="sm"
            class="h-11 flex-col gap-0.5 text-[11px]"
            :disabled="hintLoading || game.aiThinking"
            @click="onHint"
          >
            <Lightbulb class="size-4" />{{ hintLoading ? "思考" : "提示" }}
          </Button>
          <Button variant="outline" size="sm" class="h-11 flex-col gap-0.5 text-[11px]" @click="game.enterExplore()">
            <GitFork class="size-4" />推演
          </Button>
          <Button variant="outline" size="sm" class="h-11 flex-col gap-0.5 text-[11px]" @click="movesOpen = true">
            <BookOpen class="size-4" />记录
          </Button>
        </div>
      </div>

      <aside class="hidden w-[350px] shrink-0 flex-col gap-3 md:flex lg:w-[380px]">
        <div class="rounded-[var(--radius-card)] border border-line bg-surface p-4">
          <EvalBar />
        </div>
        <div class="flex min-h-0 flex-1 flex-col rounded-[var(--radius-card)] border border-line bg-surface p-3">
          <Tabs v-model="tab" class="flex min-h-0 flex-1 flex-col gap-2">
            <TabsList class="w-full">
              <TabsTrigger value="moves" class="flex-1">对局记录</TabsTrigger>
              <TabsTrigger value="analysis" class="flex-1">分析学习</TabsTrigger>
            </TabsList>
            <TabsContent value="moves" class="min-h-0 flex-1">
              <MoveList />
            </TabsContent>
            <TabsContent value="analysis">
              <AnalysisPanel :hint-loading="hintLoading" :analysis-label="analysisLabel" @hint="onHint" />
            </TabsContent>
          </Tabs>
        </div>
        <div class="rounded-[var(--radius-card)] border border-line bg-surface p-3">
          <ExploreControls v-if="game.mode === 'explore'" />
          <GameControls v-else :hint-loading="hintLoading" @hint="onHint" @new-game="newGameOpen = true" />
        </div>
      </aside>
    </main>

    <Sheet v-model:open="movesOpen">
      <SheetContent side="bottom" class="overflow-hidden" :style="{ height: '70dvh' }">
        <SheetHeader class="flex-row items-center justify-between gap-2 pr-12">
          <SheetTitle>棋谱与分析</SheetTitle>
          <Button variant="outline" size="sm" class="h-11" @click="movesOpen = false">关闭</Button>
        </SheetHeader>
        <div class="min-h-0 flex-1 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <Tabs v-model="tab" class="flex h-full min-h-0 flex-col gap-2">
            <TabsList class="w-full">
              <TabsTrigger value="moves" class="flex-1">对局记录</TabsTrigger>
              <TabsTrigger value="analysis" class="flex-1">分析学习</TabsTrigger>
            </TabsList>
            <TabsContent value="moves" class="min-h-0 flex-1"><MoveList /></TabsContent>
            <TabsContent value="analysis">
              <AnalysisPanel :hint-loading="hintLoading" :analysis-label="analysisLabel" @hint="onHint" />
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>

    <SettingsSheet v-model:open="settingsOpen" />
    <NewGameDialog v-model:open="newGameOpen" />
    <GameOverDialog
      v-model:open="gameOverOpen"
      @review="openReview"
      @new-game="
        gameOverOpen = false;
        newGameOpen = true;
      "
    />

    <Dialog v-model:open="resumeOpen">
      <DialogContent class="max-w-sm">
        <DialogHeader>
          <DialogTitle>发现未完成的对局</DialogTitle>
          <DialogDescription>要继续上次的对局，还是重新开始？</DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2">
          <Button variant="outline" @click="discardSaved">新开一局</Button>
          <Button @click="resumeSaved">继续上局</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
