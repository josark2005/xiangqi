<script setup lang="ts">
import { GraduationCap, Lightbulb } from "@lucide/vue";
import { useGameStore } from "@/stores/game";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import CoachBubble from "./CoachBubble.vue";

defineProps<{ hintLoading?: boolean; analysisLabel?: string }>();
const emit = defineEmits<{ (e: "hint"): void }>();
const game = useGameStore();
</script>

<template>
  <div class="flex flex-col gap-4">
    <section class="flex flex-col gap-2">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-medium text-ink">最佳着法</h3>
        <Button size="sm" variant="secondary" :disabled="hintLoading || game.aiThinking" @click="emit('hint')">
          <Lightbulb class="size-4" />
          {{ hintLoading ? "思考中…" : "提示" }}
        </Button>
      </div>
      <div v-if="game.hint" class="rounded-xl border border-line bg-raised/60 p-3">
        <div class="mb-1.5 flex items-baseline gap-2">
          <span class="font-piece text-xl text-ink">{{ game.hint.notation }}</span>
          <span class="text-[11px] tabular-nums" :class="game.hint.score >= 0 ? 'text-cinnabar' : 'text-muted'">
            {{ game.hint.score > 90_000 ? "绝杀" : (game.hint.score / 100).toFixed(1) }}
          </span>
        </div>
        <ul class="flex flex-col gap-1 text-xs leading-5 text-muted">
          <li v-for="(reason, i) in game.hint.reasons" :key="i" class="flex gap-1.5">
            <span class="mt-[7px] size-1 shrink-0 rounded-full bg-accent" />
            <span>{{ reason }}</span>
          </li>
        </ul>
      </div>
      <p v-else class="text-xs leading-5 text-muted">点「提示」让引擎分析当前局面，给出最佳着法与中文理由。</p>
    </section>

    <Separator />

    <section class="flex items-center justify-between">
      <div class="flex items-center gap-2 text-sm text-ink">
        <GraduationCap class="size-4 text-muted" />
        教练点评
      </div>
      <Switch
        :model-value="game.settings.coach"
        aria-label="教练点评开关"
        @update:model-value="game.setSettings({ coach: $event })"
      />
    </section>

    <CoachBubble :note="game.coach" />

    <Separator />
    <p class="text-[11px] leading-5 text-muted">
      分析与提示使用固定的{{ analysisLabel ?? "深度分析" }}档位，与对局难度无关，保证点评公平。
    </p>
  </div>
</template>
