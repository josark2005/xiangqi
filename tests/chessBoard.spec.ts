import { beforeEach, describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ChessBoard from "@/components/board/ChessBoard.vue";
import { useGameStore } from "@/stores/game";
import { BLACK, PieceType, RED, encode, squareIndex } from "@/core/types";

function mountBoard() {
  return mount(ChessBoard, { global: { plugins: [createPinia()] } });
}

const pawn = squareIndex(6, 2);
const pawnForward = squareIndex(5, 2);

describe("ChessBoard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it("renders all 32 pieces and 90 tap targets on the initial board", () => {
    const wrapper = mountBoard();
    expect(wrapper.findAll("[data-piece]")).toHaveLength(32);
    expect(wrapper.findAll("[data-square]")).toHaveLength(90);
    // the corner square (index 0) must exist too
    expect(wrapper.find('[data-piece="0"]').exists()).toBe(true);
    expect(wrapper.find('[data-square="0"]').exists()).toBe(true);
  });

  it("marks the coach recommendation on the board and hides it when the coach is off", async () => {
    const wrapper = mountBoard();
    const game = useGameStore();
    game.setRecommendation({
      move: { from: squareIndex(7, 7), to: squareIndex(7, 4) },
      notation: "炮二平五",
      score: 20,
      reasons: ["测试"],
    });
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-arrow="coach"]').exists()).toBe(true);

    game.setSettings({ coach: false });
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-arrow="coach"]').exists()).toBe(false);
  });

  it("shows legal targets after selecting a piece", async () => {
    const wrapper = mountBoard();
    await wrapper.find(`[data-square="${pawn}"]`).trigger("click");
    expect(wrapper.find(`[data-target="${pawnForward}"]`).exists()).toBe(true);
    // pawn cannot jump two squares
    expect(wrapper.find(`[data-target="${squareIndex(4, 2)}"]`).exists()).toBe(false);
  });

  it("plays a move by tapping the destination", async () => {
    const wrapper = mountBoard();
    const game = useGameStore();
    await wrapper.find(`[data-square="${pawn}"]`).trigger("click");
    await wrapper.find(`[data-square="${pawnForward}"]`).trigger("click");
    expect(game.mainlineTip).not.toBe(game.rootId);
    expect(game.mainlineNodes).toHaveLength(2);
  });

  it("ignores illegal destinations", async () => {
    const wrapper = mountBoard();
    const game = useGameStore();
    await wrapper.find(`[data-square="${pawn}"]`).trigger("click");
    await wrapper.find(`[data-square="${squareIndex(4, 2)}"]`).trigger("click");
    expect(game.mainlineTip).toBe(game.rootId);
  });

  it("highlights the king when in check", async () => {
    const wrapper = mountBoard();
    const game = useGameStore(); // same pinia the mounted board uses
    const root = game.nodes[game.rootId];
    root.position.board = new Int8Array(90);
    root.position.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    root.position.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    root.position.board[squareIndex(5, 4)] = encode(PieceType.R, BLACK);
    await wrapper.vm.$nextTick();
    const king = wrapper.find(`[data-piece="${squareIndex(9, 4)}"]`);
    expect(king.exists()).toBe(true);
    expect(king.attributes("data-checked")).toBe("true");
  });
});
