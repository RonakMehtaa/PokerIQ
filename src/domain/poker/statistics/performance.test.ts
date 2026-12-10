import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import { extractAdvancedEvidence } from "./advanced-evidence";
import { extractEvidence } from "./evidence";
import type { RevisionInput } from "./model";

const advanced = process.env.POKERIQ_STATS_ADVANCED_BENCHMARK === "1";
const extract = advanced ? extractAdvancedEvidence : extractEvidence;
test.skipIf(!advanced && process.env.POKERIQ_STATS_BENCHMARK !== "1")(
  "measures extraction on the synthetic benchmark dataset",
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
    for (let i = 0; i < 1000; i++) extract(inputs[i % inputs.length]);
    for (const count of advanced ? [10000] : [10000, 100000]) {
      let evidence = 0;
      const start = performance.now();
      for (let i = 0; i < count; i++)
        evidence += extract(inputs[i % inputs.length]).length;
      const elapsed = (performance.now() - start) / 1000;
      expect(evidence).toBeGreaterThan(count);
      process.stdout.write(
        `Extraction ${count} hands · ${elapsed.toFixed(3)} s · ${Math.round(count / elapsed)} hands/s · ${evidence} evidence rows\n`,
      );
    }
  },
  60_000,
);
