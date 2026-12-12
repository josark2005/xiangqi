import type { DifficultyPreset } from "@/core/difficulty";
import type { SearchConfig, SearchResult } from "@/core/search";
import type { WorkerRequest, WorkerResponse } from "@/core/protocol";
import type { Position } from "@/core/types";

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror?: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
  terminate?(): void;
}

/** Creates the worker used for a search; called again after a cancel or a crash. */
export type WorkerFactory = () => WorkerLike;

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

/**
 * Compact signature of the repetition/perpetual-check history. Two positions with the
 * same board hash can still differ here, and the search result depends on it.
 */
function historySignature(position: Position): string {
  const historyLength = position.history.length;
  const tail = position.history.slice(-4).join(",");
  const checks = position.checkHistory
    .slice(-4)
    .map((inCheck) => (inCheck ? "1" : "0"))
    .join("");
  return historyLength + "|" + tail + "|" + checks;
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

function createDefaultWorker(): WorkerLike {
  return new Worker(new URL("../workers/engine.worker.ts", import.meta.url), { type: "module" });
}

export class EngineClient {
  private worker: WorkerLike | null = null;
  private readonly workerFactory: WorkerFactory;
  /** Only a factory can produce a replacement worker after terminate(). */
  private readonly canRestart: boolean;
  private workerError: Error | null = null;
  private nextId = 1;
  private inFlight: Job | null = null;
  /** True while the worker is executing a search (even one the client has abandoned). */
  private busy = false;
  private queue: Job[] = [];
  private jobs = new Map<number, Job>();
  private cache = new Map<string, SearchResult>();

  constructor(workerOrFactory: WorkerLike | WorkerFactory = createDefaultWorker) {
    if (typeof workerOrFactory === "function") {
      this.workerFactory = workerOrFactory;
      this.canRestart = true;
    } else {
      const worker = workerOrFactory;
      this.workerFactory = () => worker;
      this.canRestart = false;
    }
    this.startWorker();
  }

  requestMove(position: Position, difficulty: DifficultyPreset): Promise<SearchResult> {
    return this.enqueue(
      position,
      {
        maxDepth: difficulty.maxDepth,
        timeMs: difficulty.timeMs,
        randomness: difficulty.randomness,
        topK: difficulty.topK,
      },
      3,
    );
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

  /**
   * Drop everything queued or running; their promises reject with a cancellation error.
   * The worker is terminated and recreated so the abandoned search stops consuming CPU.
   */
  cancelAll(): void {
    const error = new Error("search cancelled");
    const hadInFlight = this.inFlight !== null;
    if (this.inFlight) {
      const job = this.inFlight;
      this.inFlight = null;
      job.cancelled = true;
      job.reject(error);
      // With a restarted worker no late reply can arrive, so forget the job now.
      if (this.canRestart) this.jobs.delete(job.requestId);
    }
    for (const job of this.queue) {
      job.cancelled = true;
      this.jobs.delete(job.requestId);
      job.reject(error);
    }
    this.queue = [];
    if (!hadInFlight) return;
    if (this.canRestart) {
      this.restartWorker();
    } else {
      // Cannot replace an injected worker: stay busy until its late reply arrives.
      this.busy = true;
    }
  }

  private startWorker(): void {
    this.busy = false;
    try {
      const worker = this.workerFactory();
      this.worker = worker;
      this.workerError = null;
      worker.onmessage = (event) => {
        if (this.worker === worker) this.handleMessage(event.data);
      };
      worker.onerror = (event) => {
        if (this.worker !== worker) return;
        event.preventDefault?.();
        this.handleWorkerFailure(worker, event.message || "worker error");
      };
      worker.onmessageerror = () => {
        if (this.worker === worker) this.handleWorkerFailure(worker, "worker message could not be deserialized");
      };
    } catch (error) {
      this.worker = null;
      this.workerError = new Error("engine worker is unavailable: " + toError(error).message);
    }
  }

  private restartWorker(): void {
    if (!this.canRestart) return;
    const previous = this.worker;
    this.worker = null;
    this.busy = false;
    if (previous) {
      try {
        previous.terminate?.();
      } catch {
        /* terminating a dead worker is not an error */
      }
    }
    this.startWorker();
  }

  private handleWorkerFailure(worker: WorkerLike, reason: string): void {
    if (worker !== this.worker) return;
    const error = new Error("engine worker failed: " + reason);
    this.rejectAll(error);
    this.workerError = error;
    if (this.canRestart) this.restartWorker();
  }

  /** Reject the running and queued jobs and forget them. */
  private rejectAll(error: Error): void {
    if (this.inFlight) {
      const job = this.inFlight;
      this.inFlight = null;
      job.cancelled = true;
      this.jobs.delete(job.requestId);
      job.reject(error);
    }
    for (const job of this.queue) {
      job.cancelled = true;
      this.jobs.delete(job.requestId);
      job.reject(error);
    }
    this.queue = [];
    this.busy = false;
  }

  private enqueue(position: Position, config: SearchConfig, priority: JobPriority): Promise<SearchResult> {
    // The AI move is not cached: it is randomised. Everything else (analysis, coach, hint) is.
    const cacheKey =
      priority < 3
        ? position.hash +
          ":" +
          config.maxDepth +
          ":" +
          config.timeMs +
          (config.randomness ? ":r" + config.randomness + ":" + (config.topK ?? 0) : "") +
          ":" +
          historySignature(position)
        : "";
    const cached = cacheKey ? this.cache.get(cacheKey) : undefined;
    if (cached) return Promise.resolve(cached);
    if (!this.worker) {
      return Promise.reject(this.workerError ?? new Error("engine worker is unavailable"));
    }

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
    // Never post while the worker is still running a search.
    if (this.busy || this.inFlight) return;
    const job = this.queue.shift();
    if (!job) return;
    if (!this.worker) {
      this.jobs.delete(job.requestId);
      job.cancelled = true;
      job.reject(this.workerError ?? new Error("engine worker is unavailable"));
      this.pump();
      return;
    }
    this.inFlight = job;
    this.busy = true;
    try {
      this.worker.postMessage({ type: "search", requestId: job.requestId, position: job.position, config: job.config });
    } catch (error) {
      this.inFlight = null;
      this.busy = false;
      this.jobs.delete(job.requestId);
      job.reject(toError(error));
      this.pump();
    }
  }

  private handleMessage(message: WorkerResponse): void {
    const job = this.jobs.get(message.requestId);
    if (!job) return; // stale reply from a cancelled or superseded search
    this.jobs.delete(message.requestId);
    if (this.inFlight === job) this.inFlight = null;
    this.busy = false;
    if (!job.cancelled) {
      if (message.type === "result") {
        if (job.cacheKey) {
          if (this.cache.size > 200) this.cache.clear();
          this.cache.set(job.cacheKey, message.result);
        }
        job.resolve(message.result);
      } else {
        job.reject(new Error(message.message));
      }
    }
    this.pump();
  }
}
