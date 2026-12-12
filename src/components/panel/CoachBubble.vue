<script setup lang="ts">
import { computed } from "vue";
import { COACH_GRADES } from "@/lib/grades";
import type { CoachNote } from "@/stores/game";

const props = defineProps<{ note: CoachNote | null }>();

const grade = computed(() => (props.note ? COACH_GRADES[props.note.grade] : null));
</script>

<template>
  <div v-if="note && grade" class="rounded-xl border border-line bg-raised/60 p-3 text-xs leading-5">
    <div class="mb-1 flex items-center gap-2">
      <span class="rounded-full px-2 py-0.5 text-[10px] font-medium" :class="grade.className">{{ grade.label }}</span>
      <span v-if="note.loss > 0.1" class="text-ink-muted">损失约 {{ note.loss.toFixed(1) }} 兵</span>
      <span v-else class="text-ink-muted">与引擎首选一致</span>
    </div>
    <p class="text-ink-muted">
      引擎认为最佳着法是
      <span class="font-piece text-[13px] text-ink">{{ note.bestNotation }}</span>。
    </p>
  </div>
  <p v-else class="text-xs leading-5 text-ink-muted">
    走子后这里会显示教练点评（妙手 / 好棋 / 一般 / 疑问手 / 漏着）。
  </p>
</template>
