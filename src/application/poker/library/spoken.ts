// Normalize only at conversion. Keep the user's words in the draft and preview editor.
const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const words = new RegExp(
  "\\b(?:" + [...small, ...tens, "hundred"].join("|") + ")\\b",
  "gi",
);
const quantity = new RegExp(
  words.source + "(?:[ -]+" + words.source + ")*",
  "gi",
);

function amount(raw: string, chips: boolean) {
  const parts = raw.toLowerCase().split(/[ -]+/);
  const unit = small.indexOf(parts[0]);
  if (parts.length === 1 && unit >= 0) return String(unit);
  let n = 0;
  if (unit > 0 && unit < 10 && parts[1] === "hundred") {
    n = unit * 100;
    parts.splice(0, 2);
    if (!parts.length) return String(n);
  }
  const ten = tens.indexOf(parts[0]);
  const last = small.indexOf(parts.at(-1)!);
  if (parts.length === 1 && last >= 0) return String(n + last);
  if (
    ten >= 0 &&
    (parts.length === 1 || (parts.length === 2 && last > 0 && last < 10))
  )
    return String(n + (ten + 2) * 10 + Math.max(last, 0));
  if (
    !n &&
    parts.length === 2 &&
    unit > 0 &&
    unit < 10 &&
    tens.includes(parts[1]) &&
    chips
  )
    return String(unit * 100 + (tens.indexOf(parts[1]) + 2) * 10);
  throw new Error(
    "Clarify “" + raw + "” using digits, for example 2.50 or 250.",
  );
}

export function spokenActions(raw: string, tournament: boolean) {
  return raw
    .replace(/\b(?:comma|period|full stop|new line|next action)\b/gi, ",")
    .replace(/\b(?:u\s+t\s+g|under the gun)\b/gi, "UTG")
    .replace(/\bcut\s*off\b/gi, "CO")
    .replace(/\bbutton\b/gi, "BTN")
    .replace(/\bsmall blind\b/gi, "SB")
    .replace(/\bbig blinds?\b/gi, "BB")
    .replace(/\b(?:high\s*jack|hijack)\b/gi, "HJ")
    .replace(
      /\b(three|four)[ -]+(bets?)\b/gi,
      (_, n, v) => (n.toLowerCase() === "three" ? "3" : "4") + v,
    )
    .replace(/\ball in\b/gi, "all-in")
    .replace(/\b(checks?) back\b/gi, "$1")
    .replace(/\b(?:he|she|they)\b/gi, "opponent")
    .replace(quantity, (raw, offset, source) => {
      const suffix = source.slice(offset + raw.length);
      // A split amount is safe only in whole chips, never in fractional BB.
      const wholeChips =
        tournament && !/^\s*(?:BB\b|dollars?\b|%|percent\b)/i.test(suffix);
      return amount(raw, wholeChips);
    })
    .replace(/\b(\d+(?:\.\d+)?)\s+dollars?\b/gi, (_, n) => "$" + n)
    .replace(/\bpercent\b/gi, "%");
}
