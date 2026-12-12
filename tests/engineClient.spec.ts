import { describe, expect, it } from "vitest";
import { createInitialPosition } from "@/core/board";
import { DIFFICULTIES } from "@/core/difficulty";
import type { WorkerRequest, WorkerResponse } from "@/core/protocol";
import type { SearchResult } from "@/core/search";
import type { Position } from "@/core/types";
import { EngineClient, type WorkerLike } from "@/workers/engineClient";

interface FakeOptions {
  /** A real terminate() kills the worker; a stubborn one keeps running so a late reply can be simulated. */
  honorTerminate?: boolean;
}

/** Models a busy worker: it runs one request at a time and only starts the next after responding. */
class FakeWorker implements WorkerLike {
  readonly posted: WorkerRequest[] = [];
  readonly options: FakeOptions;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminateCalls = 0;
  /** How many times a request was posted while another was still running. */
  concurrentPosts = 0;

  private pending: WorkerRequest[] = [];
  private current: WorkerRequest | null = null;

  constructor(options: FakeOptions = {}) {
    this.options = options;
  }

  postMessage(message: WorkerRequest): void {
    structuredClone(message); // the real worker boundary would throw on proxies
    if (this.current) this.concurrentPosts++;
    this.posted.push(message);
    this.pending.push(message);
    this.advance();
  }

  respond(message: WorkerResponse): void {
    if (!this.current) throw new Error("no request in flight");
    if (message.requestId !== this.current.requestId) {
      throw new Error("response for a request the worker is not processing");
    }
    // the worker is free the moment it replies, so release it before the client reacts
    this.current = null;
    this.advance();
    this.onmessage?.({ data: message } as MessageEvent<WorkerResponse>);
  }

  fail(reason = "boom"): void {
    this.onerror?.({ message: reason, preventDefault() {} } as ErrorEvent);
  }

  terminate(): void {
    this.terminateCalls++;
    if (this.options.honorTerminate === false) return;
    this.current = null;
    this.pending = [];
  }

  currentRequestId(): number {
    if (!this.current) throw new Error("no request in flight");
    return this.current.requestId;
  }

  currentPositionHash(): number {
    if (!this.current) throw new Error("no request in flight");
    return this.current.position.hash;
  }

  private advance(): void {
    if (this.current) return;
    this.current = this.pending.shift() ?? null;
  }
}

interface Harness {
  client: EngineClient;
  workers: FakeWorker[];
  worker(): FakeWorker;
}

function harness(options: FakeOptions = {}): Harness {
  const workers: FakeWorker[] = [];
  const client = new EngineClient(() => {
    const worker = new FakeWorker(options);
    workers.push(worker);
    return worker;
  });
  return {
    client,
    workers,
    worker: () => workers[workers.length - 1],
  };
}

function makePosition(hash: number): Position {
  const pos = createInitialPosition();
  pos.hash = hash;
  return pos;
}

function fakeResult(moveIndex = 0): SearchResult {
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

const CONFIG = { maxDepth: 4, timeMs: 100 };

describe("EngineClient", () => {
  it("runs one search at a time and serves hints before analysis", () => {
    const { client, worker } = harness();
    const w = worker();

    void client.requestAnalysis(makePosition(1), CONFIG); // in flight
    void client.requestAnalysis(makePosition(2), CONFIG); // queued, low priority
    void client.requestHint(makePosition(3), CONFIG); // queued, high priority
    expect(w.posted).toHaveLength(1);
    expect(w.concurrentPosts).toBe(0);

    w.respond({ type: "result", requestId: w.currentRequestId(), result: fakeResult() });
    expect(w.posted).toHaveLength(2);
    expect(w.currentPositionHash()).toBe(3);
    expect(w.concurrentPosts).toBe(0);
  });

  it("drops the late result of a cancelled search", async () => {
    const { client, workers, worker } = harness({ honorTerminate: false });
    const firstWorker = worker();

    const first = client.requestHint(makePosition(7), CONFIG);
    const rejected = expect(first).rejects.toThrow("cancelled");
    await Promise.resolve(); // let the search start
    client.cancelAll();
    await rejected;

    // the abandoned worker still finishes and reports; the client must ignore it
    firstWorker.respond({ type: "result", requestId: firstWorker.currentRequestId(), result: fakeResult() });

    const next = client.requestHint(makePosition(8), CONFIG);
    const secondWorker = worker();
    expect(secondWorker).not.toBe(firstWorker);
    expect(secondWorker.posted).toHaveLength(1);
    secondWorker.respond({ type: "result", requestId: secondWorker.currentRequestId(), result: fakeResult(1) });
    await expect(next).resolves.toMatchObject({ bestMove: fakeResult(1).bestMove });
    expect(workers).toHaveLength(2);
  });

  it("starts a new search after a cancel", async () => {
    const { client, worker } = harness();

    const first = client.requestHint(makePosition(7), CONFIG);
    const rejected = expect(first).rejects.toThrow("cancelled");
    await Promise.resolve();
    client.cancelAll();
    await rejected;

    const next = client.requestHint(makePosition(8), CONFIG);
    const w = worker();
    expect(w.currentPositionHash()).toBe(8);
    w.respond({ type: "result", requestId: w.currentRequestId(), result: fakeResult() });
    await expect(next).resolves.toMatchObject({ depth: 3 });
  });

  it("rejects the in-flight and queued jobs when the worker errors", async () => {
    const { client, workers, worker } = harness();
    const broken = worker();

    const first = client.requestAnalysis(makePosition(1), CONFIG);
    const second = client.requestHint(makePosition(2), CONFIG);
    const firstRejected = expect(first).rejects.toThrow("engine worker failed: boom");
    const secondRejected = expect(second).rejects.toThrow("engine worker failed: boom");

    broken.fail("boom");
    await firstRejected;
    await secondRejected;

    // the dead worker is replaced, so later searches still work
    expect(workers).toHaveLength(2);
    const next = client.requestHint(makePosition(3), CONFIG);
    const healthy = worker();
    healthy.respond({ type: "result", requestId: healthy.currentRequestId(), result: fakeResult() });
    await expect(next).resolves.toMatchObject({ depth: 3 });
  });

  it("does not share the cache between positions with the same board but different history", async () => {
    const { client, worker } = harness();
    const w = worker();
    const first = makePosition(11);
    first.history = [1, 2];
    first.checkHistory = [false, false];
    const second = makePosition(11);
    second.history = [1, 3];
    second.checkHistory = [false, false];

    const a = client.requestHint(first, CONFIG);
    w.respond({ type: "result", requestId: w.currentRequestId(), result: fakeResult() });
    await a;

    const b = client.requestHint(second, CONFIG);
    expect(w.posted).toHaveLength(2);
    w.respond({ type: "result", requestId: w.currentRequestId(), result: fakeResult(1) });
    await expect(b).resolves.toMatchObject({ bestMove: fakeResult(1).bestMove });
  });

  it("caches completed analysis per position", async () => {
    const { client, worker } = harness();
    const w = worker();
    const pos = makePosition(11);

    const first = client.requestHint(pos, CONFIG);
    w.respond({ type: "result", requestId: w.currentRequestId(), result: fakeResult() });
    await first;

    const second = await client.requestHint(pos, CONFIG);
    expect(second.depth).toBe(3);
    expect(w.posted).toHaveLength(1);
  });

  it("accepts a reactive (proxied) position", async () => {
    const { reactive } = await import("vue");
    const { client, worker } = harness();
    const w = worker();
    const position = reactive(makePosition(31));
    const promise = client.requestHint(position, { maxDepth: 3, timeMs: 100 });
    w.respond({ type: "result", requestId: w.currentRequestId(), result: fakeResult() });
    await expect(promise).resolves.toMatchObject({ depth: 3 });
  });

  it("passes the difficulty preset to the worker", () => {
    const { client, worker } = harness();
    void client.requestMove(makePosition(21), DIFFICULTIES.master);
    const request = worker().posted[0];
    expect(request.config.maxDepth).toBe(DIFFICULTIES.master.maxDepth);
    expect(request.config.randomness).toBe(0);
  });

  it("fails requests with a clear error when the worker cannot be created", async () => {
    const client = new EngineClient(() => {
      throw new Error("Worker is not defined");
    });
    await expect(client.requestHint(makePosition(1), CONFIG)).rejects.toThrow(
      "engine worker is unavailable: Worker is not defined",
    );
  });
});
