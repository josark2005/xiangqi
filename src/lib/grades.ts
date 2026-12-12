import type { CoachNote } from "@/stores/game";

export const COACH_GRADES: Record<CoachNote["grade"], { label: string; className: string }> = {
  brilliant: { label: "妙手", className: "bg-good/10 text-good" },
  good: { label: "好棋", className: "bg-good/10 text-good" },
  inaccuracy: { label: "一般", className: "bg-raised text-ink-muted" },
  mistake: { label: "疑问手", className: "bg-bad/10 text-bad" },
  blunder: { label: "漏着", className: "bg-bad/15 text-bad" },
};
