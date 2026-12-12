import { useGameStore } from "@/stores/game";

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!context) context = new AudioContext();
  if (context.state === "suspended") void context.resume();
  return context;
}

function tone(
  ctx: AudioContext,
  freq: number,
  duration: number,
  type: OscillatorType,
  gainValue: number,
  delay = 0,
): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.value = freq;
  const start = ctx.currentTime + delay;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

export type SoundKind = "move" | "capture" | "check" | "end";

export function useSound() {
  const game = useGameStore();

  function play(kind: SoundKind): void {
    if (!game.settings.sound) return;
    const ctx = audioContext();
    if (!ctx) return;
    switch (kind) {
      case "move":
        tone(ctx, 300, 0.08, "triangle", 0.12);
        break;
      case "capture":
        tone(ctx, 180, 0.12, "square", 0.1);
        tone(ctx, 120, 0.14, "triangle", 0.12, 0.02);
        break;
      case "check":
        tone(ctx, 660, 0.1, "sine", 0.14);
        tone(ctx, 880, 0.16, "sine", 0.12, 0.1);
        break;
      case "end":
        tone(ctx, 523, 0.18, "sine", 0.12);
        tone(ctx, 392, 0.22, "sine", 0.12, 0.16);
        tone(ctx, 262, 0.32, "sine", 0.12, 0.34);
        break;
    }
  }

  return { play };
}
