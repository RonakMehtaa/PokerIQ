import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import { extractEvidence } from "./evidence";
import type { RevisionInput } from "./model";

test.skipIf(process.env.POKERIQ_STATS_BENCHMARK !== "1")(
  "measures extraction on 10k and 100k synthetic revisions",
  () => {
    const inputs: RevisionInput[] = [
      "walk",
      "six-max",
      "nine-max",
      "four-bet",
      "tournament-runouts",
      "reopened",
    ].map((name) => {
      const file = new URL(
        `../../../application/poker/parsing/fixtures/${name}.txt`,
        import.meta.url,
      );
      const parsed = parseHistory(readFileSync(file)).records[0];
      if (!parsed.hand || parsed.status !== "valid")
        throw new Error("Benchmark fixture was not validated");
      return {
        id: name,
        hand: parsed.hand,
        coverage: "complete_import",
        settlement: parsed.settlement ?? undefined,
      };
    });
    for (let i = 0; i < 1000; i++) extractEvidence(inputs[i % inputs.length]);
    for (const count of [10000, 100000]) {
      let evidence = 0;
      const start = performance.now();
      for (let i = 0; i < count; i++)
        evidence += extractEvidence(inputs[i % inputs.length]).length;
      const elapsed = (performance.now() - start) / 1000;
      expect(evidence).toBeGreaterThan(count);
      console.log(
        `Extraction ${count} hands · ${elapsed.toFixed(3)} s · ${Math.round(count / elapsed)} hands/s · ${evidence} evidence rows`,
      );
    }
  },
  60_000,
);
