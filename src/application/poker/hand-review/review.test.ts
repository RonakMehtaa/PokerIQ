import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import {
  bettingLock,
  calculateAdjustment,
} from "@/domain/poker/math/adjustment";
import { calculateEquity } from "@/domain/poker/equity/calculate";
import { callValue } from "@/domain/poker/math/decision";
import { fraction } from "@/domain/poker/statistics/model";
import { assessHand, reviewPoint } from "./assessment";
import { decisionFor, questionContext } from "./conversation";
import { comparableHands } from "./comparable";
import { demoEvidence, demoModel, geminiDemo } from "./demo";

const text = readFileSync(
  new URL("../parsing/fixtures/variance-flop.txt", import.meta.url),
  "utf8",
);

function input(history = text) {
  const record = parseHistory(Buffer.from(history)).records[0];
  expect(record.status).toBe("valid");
  if (!record.hand) throw new Error("Missing synthetic hand");
  return { hand: record.hand, settlement: record.settlement ?? undefined };
}

it("prioritizes recorded commitment independent of the result and hides later information", () => {
  const winning = assessHand(input());
  const losing = assessHand(
    input(text.replace("9d", "Jc").replace("AWARD\tAlder", "AWARD\tBirch")),
  );
  expect(winning.net).toBe(10000n);
  expect(losing.net).toBe(-10000n);
  const point = winning.points[0];
  expect(point).toMatchObject({
    street: "flop",
    strength: "One pair · Ace",
    terminal: true,
    board: ["2c", "7c", "Ts"],
    pockets: [
      { seat: 1, cards: ["As", "Ad"] },
      { seat: 2, cards: [null, null] },
    ],
  });
  expect(point.potOdds?.required).toEqual(fraction(49n, 100n));
  expect(losing.points[0]).toEqual(point);
  expect(reviewPoint(point)).toMatch(/depends on which hands/);
  const firstQuestion = decisionFor(
    winning,
    questionContext("What equity did I need on the flop?"),
  );
  expect(firstQuestion).toEqual(point);
  expect(
    decisionFor(
      winning,
      questionContext("How sensitive was that to the range?", point),
    ),
  ).toEqual(point);
  expect(
    decisionFor(
      winning,
      questionContext("What equity did I need on the river?"),
    ),
  ).toBeNull();
});

it("retains partial records and missing opponent cards without verified prices or variance claims", () => {
  const sample = input();
  const partial = assessHand({
    ...sample,
    hand: {
      ...sample.hand,
      status: "partial",
      cards: sample.hand.cards.filter(
        (card) => card.location !== "hole" || card.seat === 1,
      ),
    },
  });
  expect(partial.timeline.map((item) => item.street)).toEqual([
    "preflop",
    "flop",
    "turn",
    "river",
  ]);
  expect(
    decisionFor(partial, questionContext("What price did I face on the flop?")),
  ).toBeNull();
  const lock = bettingLock(sample);
  expect(lock.status).toBe("eligible");
  if (lock.status !== "eligible") throw new Error("Expected an eligible lock");
  const result = calculateAdjustment(lock, 31);
  expect(result.players.find((player) => player.seat === 1)?.award).toBe(
    20000n,
  );
});

it("compares explicit weighted ranges using the existing calculator", () => {
  const board = ["2c", "7c", "Ts", "9d", "3h"] as const;
  const result = calculateEquity(
    {
      players: [
        { kind: "known", cards: ["As", "Ad"] },
        {
          kind: "range",
          entries: [
            { selection: "KhKd", weight: "3" },
            { selection: "7h7d", weight: "1" },
          ],
        },
      ],
      board,
    },
    { mode: "exact" },
  );
  const equity = result.players[0].equity;
  expect(fraction(equity.numerator, equity.denominator)).toEqual(
    fraction(3n, 4n),
  );
  expect(callValue(150n, 75n, result.players[0].equity)?.incremental).toEqual(
    fraction(375n, 4n),
  );
});

it("creates a validated similar-hands filter without using opponent cards", () => {
  const sample = assessHand(input());
  const link = comparableHands(
    { from: "2026-01-01", source: "import", position: "BB", a: "excluded" },
    sample,
  );
  const params = new URL(link!, "https://example.com").searchParams;
  expect(Object.fromEntries(params)).toMatchObject({
    from: "2026-01-01",
    source: "import",
    mode: "cash",
    starting: "AA",
    shape: "pair",
    status: "complete",
  });
  expect(params.has("a")).toBe(false);
  expect(comparableHands({}, { ...sample, starting: null })).toBeNull();
});

const reply = (part: object) =>
  Response.json({ candidates: [{ content: { parts: [part] } }] });
const toolCall = {
  functionCall: { name: "verified_river_math", args: {} },
  thoughtSignature: "check-signature",
};

it("calls Gemini only with the synthetic input, then supplies authoritative exact math", async () => {
  const send = vi.fn<typeof fetch>();
  send
    .mockResolvedValueOnce(reply(toolCall))
    .mockResolvedValueOnce(reply({ text: '{"lesson":"compare"}' }));
  await expect(geminiDemo("fake", demoModel, send).lesson()).resolves.toBe(
    "compare",
  );
  expect(send).toHaveBeenCalledTimes(2);
  const first = JSON.parse(String(send.mock.calls[0][1]?.body));
  const second = JSON.parse(String(send.mock.calls[1][1]?.body));
  expect(first.contents[0].parts[0].text).toContain("synthetic example");
  expect(second.contents[1].parts).toEqual([toolCall]);
  expect(second.contents[2].parts[0].functionResponse.response).toEqual({
    pot: "150",
    call: "75",
    required: "33.33%",
    equityCases: [
      { share: "20%", ev: "−30.00" },
      { share: "40%", ev: "15.00" },
    ],
  });
  expect(demoEvidence()).toEqual(
    second.contents[2].parts[0].functionResponse.response,
  );
});

it("rejects unexpected tool input, unsupported claims and provider quota errors", async () => {
  const send = vi.fn<typeof fetch>();
  send.mockResolvedValueOnce(
    reply({
      functionCall: { name: "verified_river_math", args: { owner: "invalid" } },
    }),
  );
  await expect(geminiDemo("fake", demoModel, send).lesson()).rejects.toThrow(
    /unavailable/,
  );
  expect(send).toHaveBeenCalledTimes(1);
  send
    .mockResolvedValueOnce(reply(toolCall))
    .mockResolvedValueOnce(
      reply({ text: '{"lesson":"missing","extra":"claim"}' }),
    );
  await expect(geminiDemo("fake", demoModel, send).lesson()).rejects.toThrow(
    /unavailable/,
  );
  send.mockResolvedValueOnce(new Response(null, { status: 429 }));
  await expect(geminiDemo("fake", demoModel, send).lesson()).rejects.toThrow(
    /quota/,
  );
});
