<script setup lang="ts">
import { ref } from "vue";
import { ArrowLeftRight } from "@lucide/vue";
import { DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from "@/core/difficulty";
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
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";

defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: "update:open", v: boolean): void }>();
const game = useGameStore();
const confirmSwitchOpen = ref(false);

function switchSide(): void {
  confirmSwitchOpen.value = false;
  game.switchSide();
  emit("update:open", false);
}
</script>

<template>
  <Sheet :open="open" @update:open="emit('update:open', $event)">
    <SheetContent side="right" class="w-full sm:max-w-sm">
      <SheetHeader>
        <SheetTitle>设置</SheetTitle>
        <SheetDescription>对局偏好会保存在本机。</SheetDescription>
      </SheetHeader>
      <div class="flex flex-col gap-5 px-1 py-4">
        <section class="flex flex-col gap-2">
          <label id="difficulty-label" for="difficulty-select" class="text-xs font-medium text-ink-muted"
            >AI 难度</label
          >
          <Select :model-value="game.difficulty" @update:model-value="game.setDifficulty($event as DifficultyId)">
            <SelectTrigger id="difficulty-select" aria-labelledby="difficulty-label" class="w-full"
              ><SelectValue
            /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="id in DIFFICULTY_ORDER" :key="id" :value="id">{{ DIFFICULTIES[id].label }}</SelectItem>
            </SelectContent>
          </Select>
        </section>

        <Separator />

        <section class="flex items-center justify-between">
          <span class="text-sm">深色主题</span>
          <Switch
            :model-value="game.settings.theme === 'dark'"
            aria-label="深色主题"
            @update:model-value="game.setSettings({ theme: $event ? 'dark' : 'light' })"
          />
        </section>
        <section class="flex items-center justify-between">
          <span class="text-sm">音效</span>
          <Switch
            :model-value="game.settings.sound"
            aria-label="音效"
            @update:model-value="game.setSettings({ sound: $event })"
          />
        </section>
        <section class="flex items-center justify-between gap-3">
          <span class="flex flex-col">
            <span class="text-sm">教学模式</span>
            <span class="text-[11px] text-ink-muted">教练推荐着法、棋盘标注与点评</span>
          </span>
          <Switch
            :model-value="game.settings.coach"
            aria-label="教学模式"
            @update:model-value="game.setSettings({ coach: $event })"
          />
        </section>
        <section class="flex items-center justify-between">
          <span class="text-sm">坐标记谱</span>
          <Switch
            :model-value="game.settings.notation === 'coordinate'"
            aria-label="坐标记谱"
            @update:model-value="game.setSettings({ notation: $event ? 'coordinate' : 'chinese' })"
          />
        </section>

        <Separator />

        <Button variant="outline" class="gap-2" @click="confirmSwitchOpen = true">
          <ArrowLeftRight class="size-4" />
          {{ game.playerSide === 0 ? "换边执黑" : "换边执红" }}
        </Button>
      </div>
    </SheetContent>
  </Sheet>

  <Dialog v-model:open="confirmSwitchOpen">
    <DialogContent class="max-w-sm">
      <DialogHeader>
        <DialogTitle>确认换边？</DialogTitle>
        <DialogDescription>换边会重新开始一局，当前对局的进度将丢失。</DialogDescription>
      </DialogHeader>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="confirmSwitchOpen = false">取消</Button>
        <Button variant="destructive" @click="switchSide">确认换边</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
