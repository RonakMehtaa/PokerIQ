const maxAmount = 9_223_372_036_854_775_807n;

export function isAmount(value: unknown): value is bigint {
  return typeof value === "bigint" && value >= 0n && value <= maxAmount;
}

export function encodeAmount(value: bigint): string {
  if (!isAmount(value))
    throw new RangeError("Amount must fit a nonnegative PostgreSQL bigint.");
  return value.toString();
}

export function decodeAmount(value: unknown): bigint {
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]{0,18})$/.test(value)) {
    throw new TypeError("Amount must be a canonical decimal string.");
  }
  const amount = BigInt(value);
  if (!isAmount(amount))
    throw new RangeError("Amount exceeds the bigint range.");
  return amount;
}
