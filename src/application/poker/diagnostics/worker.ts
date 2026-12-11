import { diagnostics } from "./compute";
import type { DiagnosticConfig, Snapshot } from "./model";
self.onmessage = (
  event: MessageEvent<{ snapshot: Snapshot; config: DiagnosticConfig }>,
) => {
  try {
    self.postMessage({
      result: diagnostics(event.data.snapshot, event.data.config),
    });
  } catch {
    self.postMessage({ error: "The statistical calculation was interrupted." });
  }
};
