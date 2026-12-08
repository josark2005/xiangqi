import type { DifficultyPreset } from "@/core/difficulty";
import type { SearchConfig, SearchResult } from "@/core/search";
import type { WorkerRequest, WorkerResponse } from "@/core/protocol";
import type { Position } from "@/core/types";

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  terminate?(): void;
}

export type JobPriority = 0 | 1 | 2 | 3; // 3 = AI move, 2 = hint, 1 = coach, 0 = eval bar

interface Job {
  requestId: number;
  priority: JobPriority;
  position: Position;
  config: SearchConfig;
  cacheKey: string;
  resolve: (result: SearchResult) => void;
  reject: (error: Error) => void;
  cancelled: boolean;
}

/** Vue reactive proxies cannot be structured-cloned; send a plain snapshot instead. */
function plainPosition(position: Position): Position {
  return {
    board: position.board.slice(),
    side: position.side,
    halfMoves: position.halfMoves,
    hash: position.hash,
    history: [...position.history],
    checkHistory: [...position.checkHistory],
  };
}

function createDefaultWorker(): WorkerLike {
  return new Worker(new URL("../workers/engine.worker.ts", import.meta.url), { type: "module" });
}

export class EngineClient {
  private worker: WorkerLike;
  private nextId = 1;
  private inFlight: Job | null = null;
  private queue: Job[] = [];
  private jobs = new Map<number, Job>();
  private cache = new Map<string, SearchResult>();
  private onInfo: ((result: SearchResult) => void) | null = null;

  constructor(worker: WorkerLike = createDefaultWorker()) {
    this.worker = worker;
    this.worker.onmessage = (event) => this.handleMessage(event.data);
  }

  /** Subscribe to intermediate (per-depth) results of the current search. */
  setInfoListener(listener: ((result: SearchResult) => void) | null): void {
    this.onInfo = listener;
  }

  requestMove(position: Position, difficulty: DifficultyPreset): Promise<SearchResult> {
    return this.enqueue(position, {
      maxDepth: difficulty.maxDepth,
      timeMs: difficulty.timeMs,
      randomness: difficulty.randomness,
      topK: difficulty.topK,
    }, 3);
  }

  requestHint(position: Position, config: SearchConfig): Promise<SearchResult> {
    return this.enqueue(position, config, 2);
  }

  requestCoach(position: Position, config: SearchConfig): Promise<SearchResult> {
    return this.enqueue(position, config, 1);
  }

  requestAnalysis(position: Position, config: SearchConfig): Promise<SearchResult> {
    return this.enqueue(position, config, 0);
  }

  /** Drop everything queued or running; their promises reject with a cancellation error. */
  cancelAll(): void {
    const error = new Error("search cancelled");
    if (this.inFlight) {
      this.inFlight.cancelled = true;
      this.inFlight.reject(error);
      this.jobs.delete(this.inFlight.requestId);
      this.inFlight = null;
    }
    for (const job of this.queue) {
      job.cancelled = true;
      job.reject(error);
      this.jobs.delete(job.requestId);
    }
    this.queue = [];
  }

  private enqueue(position: Position, config: SearchConfig, priority: JobPriority): Promise<SearchResult> {
    const cacheKey = priority === 2 || priority <= 1
      ? position.hash + ":" + config.maxDepth + ":" + config.timeMs + (config.randomness ? ":r" : "")
      : "";
    const cached = cacheKey ? this.cache.get(cacheKey) : undefined;
    if (cached) return Promise.resolve(cached);

    return new Promise<SearchResult>((resolve, reject) => {
      const job: Job = {
        requestId: this.nextId++,
        priority,
        position: plainPosition(position),
        config,
        cacheKey,
        resolve,
        reject,
        cancelled: false,
      };
      this.jobs.set(job.requestId, job);
      // higher priority first, FIFO within the same priority
      const index = this.queue.findIndex((q) => q.priority < priority);
      if (index === -1) this.queue.push(job);
      else this.queue.splice(index, 0, job);
      this.pump();
    });
  }

  private pump(): void {
    if (this.inFlight) return;
    const job = this.queue.shift();
    if (!job) return;
    this.inFlight = job;
    try {
      this.worker.postMessage({ type: "search", requestId: job.requestId, position: job.position, config: job.config });
    } catch (error) {
      this.inFlight = null;
      this.jobs.delete(job.requestId);
      job.reject(error instanceof Error ? error : new Error(String(error)));
      this.pump();
    }
  }

  private handleMessage(message: WorkerResponse): void {
    const job = this.jobs.get(message.requestId);
    // stale results from a cancelled or superseded search are ignored
    if (!job || job.cancelled) return;
    if (message.type === "info") {
      if (this.inFlight === job) this.onInfo?.(message.result);
      return;
    }
    this.jobs.delete(message.requestId);
    if (this.inFlight === job) this.inFlight = null;
    if (message.type === "result") {
      if (job.cacheKey) {
        if (this.cache.size > 200) this.cache.clear();
        this.cache.set(job.cacheKey, message.result);
      }
      job.resolve(message.result);
    } else {
      job.reject(new Error(message.message));
    }
    this.pump();
  }
}
