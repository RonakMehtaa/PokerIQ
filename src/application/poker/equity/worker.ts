import {
  calculateEquity,
  type EquityInput,
  type EquityOptions,
  type EquityProgress,
  type EquityResult,
} from "@/domain/poker/equity/calculate";
import { EquityError } from "@/domain/poker/equity/cards";

export type WorkerRequest = { input: EquityInput; options: EquityOptions };
export type WorkerReply =
  | { kind: "ready" }
  | { kind: "progress"; progress: EquityProgress }
  | { kind: "result"; result: EquityResult; runtimeMs: number }
  | { kind: "failed"; message: string; code?: string };

function send(reply: WorkerReply) {
  self.postMessage(reply);
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const start = performance.now();
  let last = -Infinity;
  let phase = "";
  try {
    const result = calculateEquity(event.data.input, event.data.options, {
      progress(progress) {
        const now = performance.now();
        if (
          phase !== progress.phase ||
          now - last >= 50 ||
          progress.completed === progress.total
        ) {
          phase = progress.phase;
          last = now;
          send({ kind: "progress", progress });
        }
      },
    });
    send({ kind: "result", result, runtimeMs: performance.now() - start });
  } catch (error) {
    send(
      error instanceof EquityError
        ? { kind: "failed", code: error.code, message: error.message }
        : {
            kind: "failed",
            message: "The calculation could not be completed.",
          },
    );
  }
};
send({ kind: "ready" });
