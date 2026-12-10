import Link from "next/link";
import { finance } from "@/application/poker/finance/http";
import { financeUrl } from "@/application/poker/finance/filters";
import { localDay } from "@/application/poker/finance/filters";
import { money } from "@/application/poker/finance/report";
import { coverageLabel } from "@/application/poker/statistics/format";
import { pageNumber, type Query } from "@/application/poker/statistics/study";
import { Pagination, tableClass } from "@/components/study/shared";
import { Card } from "@/components/ui/card";

const path = "/reports/profitability/hands";
export const metadata = { title: "Hand result evidence" };
export default async function HandResults({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const { repo, state, zone } = await finance(query);
  const page = pageNumber(query.page);
  const flags = {
    reconciled: query.reconciled === "true" ? "true" : "",
    measurement: query.measurement === "bb" ? "bb" : "money",
  };
  const rows = await repo.financeHandRows(
    { ...state.scope, ...flags },
    (page - 1) * 24,
    25,
  );
  return (
    <main className="mx-auto min-w-0 max-w-7xl space-y-4">
      <Link
        className="text-sm text-primary underline"
        href={financeUrl("/reports/profitability", query, {
          basis: "hand",
          reconciled: undefined,
        })}
      >
        Back to profitability
      </Link>
      <h1 className="text-3xl font-semibold">Hand result evidence</h1>
      <p className="text-sm text-muted-foreground">
        {state.dateTitle} · {zone} ·{" "}
        {query.sample === "descriptive"
          ? "Recorded sample"
          : "Representative histories"}
      </p>
      <a
        href={financeUrl("/api/finance", query, {
          export: "hands",
          reconciled: flags.reconciled || undefined,
        })}
        className="text-sm text-primary underline"
      >
        Export filtered hands
      </a>
      <Card className="overflow-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Hand</th>
              <th>Date</th>
              <th>Reconciled net</th>
              <th>Reported partial</th>
              <th>Coverage</th>
              <th>Derivation</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 24).map((row) => (
              <tr key={row.id}>
                <td>
                  <Link
                    className="text-primary underline"
                    href={`/hand-history/${row.id}?revision=${row.revision_id}`}
                  >
                    {row.native_id ?? "Open hand"}
                  </Link>
                </td>
                <td className="whitespace-nowrap">
                  {row.occurred_at
                    ? localDay(new Date(row.occurred_at), zone)
                    : "Unknown"}
                </td>
                <td>{money(row.net, row.unit)}</td>
                <td>{money(row.reported, row.unit)}</td>
                <td>{coverageLabel[row.coverage] ?? row.coverage}</td>
                <td className="capitalize">{row.state}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-3 text-sm text-muted-foreground">
            No supporting hands match the selected sample.
          </p>
        )}
      </Card>
      <Pagination
        page={page}
        more={rows.length > 24}
        href={(n) => financeUrl(path, query, { ...flags, page: String(n) })}
      />
    </main>
  );
}
