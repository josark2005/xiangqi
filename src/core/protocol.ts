import type { SearchConfig, SearchResult } from "./search";
import type { Position } from "./types";

export interface SearchRequest {
  type: "search";
  requestId: number;
  position: Position;
  config: SearchConfig;
}
export interface CancelRequest {
  type: "cancel";
  requestId: number;
}
export type WorkerRequest = SearchRequest | CancelRequest;

export interface InfoMessage {
  type: "info";
  requestId: number;
  result: SearchResult;
}
export interface ResultMessage {
  type: "result";
  requestId: number;
  result: SearchResult;
}
export interface ErrorMessage {
  type: "error";
  requestId: number;
  message: string;
}
export type WorkerResponse = InfoMessage | ResultMessage | ErrorMessage;
