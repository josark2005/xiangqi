import { search } from "@/core/search";
import type { WorkerRequest, WorkerResponse } from "@/core/protocol";

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

ctx.onmessage = (event) => {
  const message = event.data;
  if (message.type !== "search") return; // a running search cannot be interrupted; stale results are dropped by the client
  const { requestId, position, config } = message;
  try {
    const result = search(position, config, (partial) => {
      ctx.postMessage({ type: "info", requestId, result: partial });
    });
    ctx.postMessage({ type: "result", requestId, result });
  } catch (error) {
    ctx.postMessage({ type: "error", requestId, message: error instanceof Error ? error.message : String(error) });
  }
};
