import type { GameMode } from "@/application/overview/types";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  signDisplay: "exceptZero",
});
const unsignedCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  trailingZeroDisplay: "stripIfInteger",
});
const tickCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
  notation: "compact",
});
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const integers = new Intl.NumberFormat("en-US");
const signedRate = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

export function formatMoney(cents: number) {
  return currency.format(cents / 100);
}

export function formatMoneyTick(dollars: number) {
  return tickCurrency.format(dollars);
}

export function formatStakes(mode: GameMode, cents: number) {
  const amount = unsignedCurrency.format(cents / 100);
  return mode === "cash"
    ? `${unsignedCurrency.format(cents / 200)} / ${amount}`
    : amount;
}

export function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value}T00:00:00Z`));
}

export function formatHands(value: number) {
  return integers.format(value);
}

export function formatRate(value: number) {
  return `${signedRate.format(value)} bb/100`;
}

export function formatPercent(value: number) {
  return `${value.toFixed(1)}%`;
}

export function formatDuration(value: number) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return hours
    ? `${hours}h ${minutes.toString().padStart(2, "0")}m`
    : `${minutes}m`;
}

export function resultTone(value: number) {
  if (value > 0) return "text-primary";
  if (value < 0) return "text-destructive";
  return "text-foreground";
}
