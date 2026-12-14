import { readFileSync } from "node:fs";

const fixture = (name: string) =>
  readFileSync(
    `src/application/poker/parsing/fixtures/${name}.txt`,
    "utf8",
  ).trim();

const walk = `Poker Hand #M12-walk: Hold'em No Limit ($0.50/$1.00) - 2026/01/14 20:00:00 UTC
Table 'Harbour' 2-max Seat #1 is the button
Seat 1: One ($100 in chips)
Seat 2: Two ($100 in chips)
One: posts small blind $0.50
Two: posts big blind $1.00
*** HOLE CARDS ***
Dealt to One [7s 2c]
One: folds
Uncalled bet ($0.50) returned to Two
Two collected $1.00 from pot
*** SUMMARY ***
Total pot $1.00 | Rake $0.00`;

export function acceptanceHistory(key = "golden") {
  const six = fixture("six-max");
  const four = fixture("four-bet").replace(
    "POST\tOne",
    "HERO\tTwo\tJh Jd\nPOST\tOne",
  );
  const limp = fixture("nine-max").replace(
    "P4: folds",
    "*** HOLE CARDS ***\nDealt to P1 [2h 2c]\nP4: folds",
  );
  const tournament = fixture("tournament-runouts").replace(
    "Alder: raises 150",
    "*** HOLE CARDS ***\nDealt to Alder [Ac Ah]\nAlder: raises 150",
  );
  const hands = [
    six.replace(" -0500", ""),
    six.replace(" - 2026/01/14 19:00:00 -0500", ""),
    ...Array<string>(6).fill(six),
    ...Array<string>(8).fill(walk),
    ...Array<string>(8).fill(four),
    ...Array<string>(6).fill(limp),
    ...Array<string>(4).fill(tournament),
    ...Array<string>(2).fill(six.split("Birch: checks")[0].trim()),
    walk.replace("One: folds", "One: calls $2.00"),
    walk.replace("Two: posts big blind $1.00", "One: posts big blind $1.00"),
  ];
  return (
    hands
      .map((hand, index) =>
        hand
          .replace(
            /^Poker Hand #[\w-]+:/,
            `Poker Hand #M12-${key}-${index + 1}:`,
          )
          .replace(
            /^PokerIQ\/1\tfour-bet\t/,
            `PokerIQ/1\tM12-${key}-${index + 1}\t`,
          )
          .replace("Tournament #SYN-7", `Tournament #M12-${key}-7`),
      )
      .join("\n\n") + "\n"
  );
}
