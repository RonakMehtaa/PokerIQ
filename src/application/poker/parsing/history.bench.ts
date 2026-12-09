import { readFileSync } from "node:fs";
import { test } from "vitest";
import { parseHistory } from "./index";

const sources = [
  "six-max",
  "nine-max",
  "tournament-runouts",
  "walk",
  "four-bet",
  "reopened",
].map((name) =>
  readFileSync(new URL("./fixtures/" + name + ".txt", import.meta.url), "utf8"),
);
const batch = new TextEncoder().encode(
  Array.from({ length: 100 }, (_, copy) =>
    sources
      .map((source) =>
        source.replace(/^(Poker Hand #|PokerIQ\/1\t)/, "$1" + copy + "-"),
      )
      .join(""),
  ).join(""),
);
const check = parseHistory(batch);
if (
  check.records.length !== 600 ||
  check.records.some((record) => record.status !== "valid")
)
  throw new Error("Expected a benchmark workload of 600 valid hands.");

test("representative synthetic batch", async ({ bench }) => {
  const result = await bench(
    "parse and validate 600 synthetic cash and tournament hands",
    () => {
      parseHistory(batch);
    },
  ).run({ time: 1000 });
  const batchMilliseconds = result.latency.mean;
  const handsPerSecond = 600_000 / batchMilliseconds;
  console.log(
    `600 hands / ${batch.byteLength} bytes · ${batchMilliseconds.toFixed(1)} ms per batch · ${Math.round(handsPerSecond)} hands/s`,
  );
});
