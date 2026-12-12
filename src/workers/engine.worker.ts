import { search } from "@/core/search";
import type { WorkerRequest, WorkerResponse } from "@/core/protocol";

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

ctx.onmessage = (event) => {
  const { requestId, position, config } = event.data;
  try {
    const result = search(position, config);
    ctx.postMessage({ type: "result", requestId, result });
  } catch (error) {
    ctx.postMessage({ type: "error", requestId, message: error instanceof Error ? error.message : String(error) });
  }
};
