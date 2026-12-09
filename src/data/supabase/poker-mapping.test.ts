import { expect, it } from "vitest";
import type { Event } from "@/domain/poker/hand";
import { decodeEvent, encodeEvent, encodePot } from "./poker-mapping";

it("separates raise-to from contributed amounts and reads both without rounding", () => {
  const event: Event = {
    kind: "raise",
    street: "flop",
    sequence: 10,
    seat: 2,
    contributed: 9_007_199_254_740_993n,
    raiseTo: 9_007_199_254_741_005n,
    allIn: null,
    source: { sourceRecordId: "record", byteFrom: 16, byteTo: 44 },
  };
  const values = encodeEvent("revision", event);
  expect(values).not.toHaveProperty("owner_id");
  expect(values.contributed).toBe("9007199254740993");
  expect(values.raise_to).toBe("9007199254741005");

  expect(
    decodeEvent({
      id: "event",
      owner_id: "caller",
      revision_id: "revision",
      sequence: values.sequence,
      kind: values.kind,
      street: values.street,
      contributed: values.contributed,
      raise_to: values.raise_to,
      returned: null,
      seat_index: 2,
      all_in: null,
      forced_bet: null,
      runout: null,
      source_record_id: "record",
      byte_from: 16,
      byte_to: 44,
    }),
  ).toEqual(event);
});

it("preserves a known zero separately from unknown pot and award amounts", () => {
  const result = encodePot("rev", "pot", {
    index: 0,
    gross: null,
    rake: 0n,
    fees: null,
    eligibleSeats: null,
    awards: [{ seat: 1, runout: 0, amount: null }],
  });
  expect(result.pot).toMatchObject({
    gross: null,
    rake: "0",
    fees: null,
    eligibility_known: false,
  });
  expect(result.awards[0].amount).toBeNull();
});
