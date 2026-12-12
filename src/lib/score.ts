import { RED, type Color } from "@/core/types";

/**
 * Engine scores are centipawns seen from Red's side: positive favours Red,
 * negative favours Black. Forced mates are reported as MATE (100_000) minus
 * the distance to mate, so anything past this threshold is a mate, not a number.
 */
const MATE_THRESHOLD = 90_000;

/**
 * Formats a Red-perspective score for display:
 * "+3.0" / "-1.2" for ordinary evaluations (the sign keeps the perspective,
 * so a tiny negative eval shows as "-0.0"), "绝杀" when Red has a forced mate,
 * "败势" when Red is getting mated, and "和棋" for a dead-even 0.
 */
export function formatScore(redScore: number): string {
  if (redScore >= MATE_THRESHOLD) return "绝杀";
  if (redScore <= -MATE_THRESHOLD) return "败势";
  if (redScore === 0) return "和棋";
  const value = redScore / 100;
  return (value > 0 ? "+" : "") + value.toFixed(1);
}

/**
 * Formats a Red-perspective score from the point of view of the side to move,
 * with an explicit label: Red to move with +300 is "红方 +3.0", Black to move
 * with +300 is "黑方 -3.0". This keeps a hint next to a Black recommendation
 * from reading as if +3.0 were good for Black.
 */
export function formatForMover(redScore: number, side: Color): string {
  const moverScore = side === RED ? redScore : -redScore;
  return `${side === RED ? "红方" : "黑方"} ${formatScore(moverScore)}`;
}
