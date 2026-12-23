"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  Assessment,
  ReviewDecision,
} from "@/application/poker/hand-review/assessment";
import { reviewPoint } from "@/application/poker/hand-review/assessment";
import {
  decisionFor,
  questionContext,
  type Topic,
} from "@/application/poker/hand-review/conversation";
import { EquityCalculator } from "@/components/equity/calculator";
import { amountText } from "@/components/library/display";
import { percent, exactDecimal } from "@/components/math/study-tools";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { callValue } from "@/domain/poker/math/decision";
import { fraction } from "@/domain/poker/statistics/model";
import { decimal } from "@/application/poker/statistics/format";

type Message = {
  question: string;
  topic: Topic;
  street?: string;
  decision: ReviewDecision | null;
};

export function ReviewChat({
  assumptions,
  assessment,
  similar,
  variance,
}: {
  assumptions?: string[];
  assessment: Assessment;
  similar: string | null;
  variance: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const price = decisionFor(assessment, { topic: "price", street: undefined });
  const prompts = [
    "Which decision should I review first?",
    price
      ? "What equity did I need on the " + price.street + "?"
      : "What do we know about the outcome?",
    ...(price ? ["How sensitive was the call to the assumed range?"] : []),
    ...(similar ? ["Have I played similar hands before?"] : []),
  ];
  function ask(question: string) {
    const clean = question.trim();
    if (!clean) return;
    const previous =
      messages.findLast((message) => message.decision)?.decision ?? undefined;
    const context = questionContext(clean, previous);
    setMessages((items) => [
      ...items.slice(-5),
      {
        question: clean,
        ...context,
        decision: decisionFor(assessment, context),
      },
    ]);
    setText("");
  }

  return (
    <Card className="min-w-0 space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="font-semibold">Ask about this hand</h2>
        <p className="text-sm text-muted-foreground">
          {assumptions
            ? "Guided answers use this reconstructed line. " +
              (assumptions.length
                ? "Assumed positions and suits can change ranges and draws. Treat equity and EV as conditional."
                : "")
            : "Private guided answers use PokerIQ’s recorded evidence."}{" "}
          This chat stays in this tab for the selected hand.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {prompts.map((question) => (
          <button
            key={question}
            className={buttonVariants(
              "outline",
              "min-h-11 max-w-full whitespace-normal text-left",
            )}
            onClick={() => ask(question)}
          >
            {question}
          </button>
        ))}
      </div>
      <div className="space-y-3" aria-live="polite" role="log">
        {messages.map((message, i) => (
          <div
            className="space-y-2 rounded-lg border border-border p-3 text-sm break-words"
            key={message.question + "/" + i}
          >
            <p className="font-medium">{message.question}</p>
            <Answer
              message={message}
              assessment={assessment}
              similar={similar}
              variance={variance}
            />
          </div>
        ))}
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask(text);
        }}
      >
        <label className="grid min-w-0 grow basis-56 gap-1 text-sm">
          Your question
          <input
            className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-base"
            value={text}
            maxLength={280}
            onChange={(event) => setText(event.target.value)}
            placeholder="Could I have played the flop differently?"
          />
        </label>
        <button
          className={buttonVariants("default", "min-h-11 disabled:opacity-60")}
          type="submit"
          disabled={!text.trim()}
        >
          Ask
        </button>
      </form>
    </Card>
  );
}

function Answer({
  message,
  assessment,
  similar,
  variance,
}: {
  message: Message;
  assessment: Assessment;
  similar: string | null;
  variance: string;
}) {
  const { decision, street, topic } = message;
  const scale = assessment.unit.kind === "currency" ? assessment.unit.scale : 0;
  if (topic === "similar")
    return similar ? (
      <p>
        Start with completed hands of the same starting-hand class and available
        position and game filters. Use the result list to compare individual
        lines.{" "}
        <Link className="text-primary underline" href={similar} target="_blank">
          Find similar hands
        </Link>
        {" · "}
        <Link
          className="text-primary underline"
          href="/statistics"
          target="_blank"
        >
          Open My Statistics
        </Link>
      </p>
    ) : (
      <p>
        The starting cards are missing, so PokerIQ cannot match this hand by
        starting class.
      </p>
    );
  if (topic === "variance")
    return (
      <p>
        {variance} The recorded outcome alone cannot establish the quality of a
        decision.
      </p>
    );
  if (topic === "unknown")
    return (
      <p>
        Ask about a named street, the biggest commitment, the price of a call, a
        hypothetical range, similar hands, or runout variance.
      </p>
    );
  if (!decision)
    return (
      <p>
        {street
          ? "There is no qualifying verified decision on the " +
            street +
            " for this question."
          : "There is no qualifying recorded decision for this question."}{" "}
        Review the action sequence for the available evidence.
      </p>
    );
  if ((topic === "price" || topic === "scenario") && decision.potOdds)
    return (
      <div className="space-y-2">
        <p className="capitalize">
          {decision.street} · action #{decision.sequence}
        </p>
        <p>
          Verified price: {amountText(decision.potOdds.call, scale)} to call for
          a break-even pot share of {percent(decision.potOdds.required)}.{" "}
          {decision.terminal
            ? "This was a terminal call."
            : "Later betting affects realization."}
        </p>
        <CallScenario
          key={decision.sequence}
          decision={decision}
          scale={scale}
        />
      </div>
    );
  return (
    <p>
      <span className="capitalize">
        {decision.street} · {decision.recordedAction} #{decision.sequence}.
      </span>{" "}
      {reviewPoint(decision)} The recorded action and its result do not settle
      the best line.
    </p>
  );
}

function CallScenario({
  decision,
  scale,
}: {
  decision: ReviewDecision;
  scale: number;
}) {
  const [entry, setEntry] = useState("");
  const [show, setShow] = useState(false);
  const raw = exactDecimal(entry, 6);
  const odds = decision.potOdds;
  const ev =
    raw === null || !odds || decision.joinedLayers
      ? null
      : callValue(odds.before, odds.call, fraction(raw, 100_000_000n));
  return (
    <div className="space-y-2">
      {decision.joinedLayers ? (
        <p>Multiple pot eligibility layers prevent a single EV comparison.</p>
      ) : (
        <label className="grid max-w-xs gap-1">
          Hypothetical pot share (%)
          <input
            className="min-h-11 rounded-md border border-border bg-background px-2 text-base"
            value={entry}
            onChange={(event) => setEntry(event.target.value)}
            inputMode="decimal"
            maxLength={10}
            placeholder="Enter an equity assumption"
          />
        </label>
      )}
      {entry && !ev && <p>Enter a percentage from 0 to 100.</p>}
      {ev && (
        <p>
          Conditional call EV {decimal(ev.incremental, scale + 2, 1n, scale)}{" "}
          versus folding at 0. Assumes the entered share, no further bets, and
          excludes fees.
        </p>
      )}
      <button
        className={buttonVariants("outline", "min-h-11")}
        onClick={() => setShow(!show)}
        aria-expanded={show}
      >
        {show ? "Close range scenario" : "Explore explicit ranges"}
      </button>
      {show && (
        <EquityCalculator
          study={{
            board: decision.board,
            players: decision.pockets.map((pocket) => ({
              label:
                pocket.seat === decision.actor ? "Hero" : "Seat " + pocket.seat,
              cards:
                pocket.seat === decision.actor ? pocket.cards : [null, null],
            })),
            notice:
              "Hypothetical scenario. Enter and label your own opponent ranges or explicit pockets. Later showdown and runout cards are excluded. Use a calculated share above only if the board and contenders still match.",
          }}
        />
      )}
    </div>
  );
}
