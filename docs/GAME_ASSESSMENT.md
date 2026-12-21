# Historical game assessment

Open **My Statistics** to read the Game Assessment for the active Scope. **Summary** and the existing tabs retain detailed metrics, eligible counts and drills. To compare periods, first define the current sample, then open **Compare with a historical baseline** and choose two inclusive dates or up to ten sessions. The baseline uses the current hero, game type, source, currency/unit, stake and table capacity. The dates and session IDs are shareable URL state.

## Evidence and interpretation

The assessment reads stored M4.1 and M4.2 evidence, reconciled hand net and signed M8.2 all-in adjustments. It reuses the M12.7 compact selection and weighted M9.1 metric projection. The M12.6 primary preflop classification is shared with Advanced Reports. Eligibility comes from the underlying canonical ledger. A narrow, owner-scoped projection adds bounded context, grouped exact sums, readiness and stable hand, revision and action references. It returns aggregates and a few examples, with no raw hand payload. Historical revisions and pending calculations stay distinct from active qualified evidence.

- Participation connects VPIP/PFR to qualified first-in raises, open limps and cold calls, then looks for where calls occur and how the relevant recorded category performed.
- Position connects seat-specific entries, raising and ledger results. Net BB and BB/100 use the recorded blind per eligible hand. Blind results include forced contributions.
- Three-betting and blind defense use legal opportunities and the first qualified steal response. Outcome-missing response distributions are withheld. Recorded opener, price and stack context appears where the projection verifies it.
- Showdown connects WTSD, W$SD and WWSF to documented pot classes and available aggression evidence. An award is distinct from net winnings.
- Results separate currencies and tournament chip units. Position, pot class, primary preflop action and showdown classifications are alternate financial breakdowns. Within each available lens a hand contributes once. Missing categories remain unknown. Gross loss concentration and supported all-in adjustment are separate descriptions.
- Historical comparisons require an explicit baseline. Overlap blocks differences. A materially different context mix is disclosed. When both samples have full common position support, the assessment can also hold position shares fixed at the baseline’s eligible opportunity weights. This is descriptive and does not control for every variable.

## Reusable contracts

The versioned model and pure rules live in `src/application/poker/intelligence`. A finding carries a rule/version ID, scope, claim category, evidence fractions and selected counts, readiness, context, financial results where applicable, priority rationale, limitations, proposed study work and reproducible evidence references. The model reserves strategic and mathematical claim categories for independently supported future rules. The initial rules summarize completed play. Outcomes cannot escalate a study priority.

One qualified observation can support a descriptive statement when related evidence exists. A rate with fewer than 30 eligible opportunities is preliminary. A recurring study topic requires at least 30 opportunities, observed repetitions across at least two recorded sessions, and a representative sample. These are review gates. The assessment reuses M9.2 for stronger historical comparisons only when coverage, sample boundaries, independent completed-session clusters, minimum materiality, uncertainty and multiple-test safeguards hold. A supported difference describes history. A higher rate or an isolated loss has no automatic strategic interpretation.

The application reads committed current evidence on each request. An edit, deletion, or calculation completion can change the assessment immediately. The same scope and samples generate supporting read-only reports and revision links. The RPC is an authenticated invoker read capped at 15,000 matched hands and inherits existing RLS. Advanced report drill-downs and M9.2 use their existing bounds.

## Acceptance

1. Open [My Statistics](https://pokeriq-jet.vercel.app/statistics). Read the Game Assessment, then use **Summary** to reach the detailed statistics.
2. Open **Edit filters** and select a completed session. Confirm the observed hand count, results and evidence change with the scope.
3. Give a completed sample a disjoint baseline. Then select the same date range or session on both sides and confirm the overlap message.
4. Expand **Evidence and limitations**. Open a supporting report or a hand. Check that eligibility, selected counts, financial units and scope match the finding.
5. For freshly imported hands with pending evidence, choose **Continue calculations**. The assessment reflects evidence as it becomes available.

See the [M13.0 verification record](product-audit/m13-0/README.md) for screenshots and benchmark measurements.
