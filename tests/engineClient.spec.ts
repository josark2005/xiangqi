import { describe, expect, it } from "vitest";
import { createInitialPosition } from "@/core/board";
import { DIFFICULTIES } from "@/core/difficulty";
import type { WorkerRequest, WorkerResponse } from "@/core/protocol";
import type { SearchResult } from "@/core/search";
import type { Position } from "@/core/types";
import { EngineClient, type WorkerLike } from "@/workers/engineClient";

class FakeWorker implements WorkerLike {
  posted: WorkerRequest[] = [];
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;

  postMessage(message: WorkerRequest): void {
    structuredClone(message); // the real worker boundary would throw on proxies
    this.posted.push(message);
  }

  respond(message: WorkerResponse): void {
    this.onmessage?.({ data: message } as MessageEvent<WorkerResponse>);
  }

  lastRequestId(): number {
    const last = this.posted[this.posted.length - 1];
    if (last.type !== "search") throw new Error("no search posted");
    return last.requestId;
  }
}

function makePosition(hash: number): Position {
  const pos = createInitialPosition();
  pos.hash = hash;
  return pos;
}

function fakeResult(moveIndex = 0): SearchResult {
  const pos = createInitialPosition();
  const to = [19, 37, 28][moveIndex];
  return {
    bestMove: { from: 81, to },
    score: 12,
    pv: [{ from: 81, to }],
    depth: 3,
    nodes: 100,
    timeMs: 10,
    rootScores: [{ move: { from: 81, to }, score: 12 }],
  };
}

describe("EngineClient", () => {
  it("runs one search at a time and serves hints before analysis", () => {
    const worker = new FakeWorker();
    const client = new EngineClient(worker);
    const config = { maxDepth: 4, timeMs: 100 };

    void client.requestAnalysis(makePosition(1), config); // in flight
    void client.requestAnalysis(makePosition(2), config); // queued, low priority
    void client.requestHint(makePosition(3), config); // queued, high priority
    expect(worker.posted).toHaveLength(1);

    worker.respond({ type: "result", requestId: worker.lastRequestId(), result: fakeResult() });
    const second = worker.posted[1];
    expect(second.type).toBe("search");
    expect(second.type === "search" && second.position.hash).toBe(3);
  });

  it("drops stale results after cancellation", async () => {
    const worker = new FakeWorker();
    const client = new EngineClient(worker);
    const config = { maxDepth: 4, timeMs: 100 };

    const first = client.requestHint(makePosition(7), config);
    await expect(Promise.race([first.catch(() => "cancelled"), Promise.resolve("pending")])).resolves.toBe("pending");
    client.cancelAll();
    await expect(first).rejects.toThrow("cancelled");

    // a late result for the cancelled request must be ignored
    worker.respond({ type: "result", requestId: worker.lastRequestId(), result: fakeResult() });

    const next = client.requestHint(makePosition(8), config);
    worker.respond({ type: "result", requestId: worker.lastRequestId(), result: fakeResult(1) });
    await expect(next).resolves.toMatchObject({ bestMove: fakeResult(1).bestMove });
  });

  it("caches completed analysis per position", async () => {
    const worker = new FakeWorker();
    const client = new EngineClient(worker);
    const config = { maxDepth: 4, timeMs: 100 };
    const pos = makePosition(11);

    const first = client.requestHint(pos, config);
    worker.respond({ type: "result", requestId: worker.lastRequestId(), result: fakeResult() });
    await first;

    const second = await client.requestHint(pos, config);
    expect(second.depth).toBe(3);
    expect(worker.posted).toHaveLength(1);
  });

  it("accepts a reactive (proxied) position", async () => {
    const { reactive } = await import("vue");
    const worker = new FakeWorker();
    const client = new EngineClient(worker);
    const position = reactive(makePosition(31));
    const promise = client.requestHint(position, { maxDepth: 3, timeMs: 100 });
    worker.respond({ type: "result", requestId: worker.lastRequestId(), result: fakeResult() });
    await expect(promise).resolves.toMatchObject({ depth: 3 });
  });

  it("passes the difficulty preset to the worker", () => {
    const worker = new FakeWorker();
    const client = new EngineClient(worker);
    void client.requestMove(makePosition(21), DIFFICULTIES.master);
    const request = worker.posted[0];
    expect(request.type === "search" && request.config.maxDepth).toBe(DIFFICULTIES.master.maxDepth);
    expect(request.type === "search" && request.config.randomness).toBe(0);
  });
});
