"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { inputClass } from "@/components/study/shared";
import {
  analysisUrl,
  encode,
  type Saved,
} from "@/application/poker/analysis/report";
import {
  columns,
  defaultConfig,
  defaultSample,
  dimensions,
  metrics,
  path,
  validateConfig,
  type Column,
  type Config,
  type Dimension,
  type FilterOptions,
  type Metric,
} from "@/application/poker/analysis/model";
import { FilterBuilder } from "./filter-builder";

const button = buttonVariants("outline", "min-h-9 px-2 text-xs");
const primary = buttonVariants("default", "min-h-9 px-3");
const field = inputClass;
const templates: {
  name: string;
  group?: Dimension;
  metric?: Metric;
  condition?: string[];
  compare?: boolean;
}[] = [
  { name: "Results by position", group: "position", metric: "net" },
  { name: "Results by starting hand", group: "starting", metric: "hands" },
  { name: "Preflop action breakdown", group: "pot", metric: "vpip" },
  { name: "Results by pot classification", group: "pot", metric: "net" },
  { name: "Postflop action breakdown", group: "street", metric: "cbet_flop" },
  { name: "Showdown and non-showdown", group: "showdown", metric: "net" },
  { name: "Results by stack depth", group: "depth", metric: "bb100" },
  { name: "Results by flop texture", group: "texture", metric: "net" },
  {
    name: "All-in adjustment coverage",
    group: "adjustment_status",
    metric: "covered_adjustment",
  },
  {
    name: "Session comparison",
    group: "session_name",
    metric: "net",
    compare: true,
  },
  { name: "Unreviewed hands", condition: ["review", "unreviewed"] },
];

export function AnalysisEditor({
  initial,
  saved,
  options,
  active,
  children,
}: {
  initial: Config;
  saved: Saved[];
  options: FilterOptions;
  active?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [id, setId] = useState(active);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, start] = useTransition();
  const [template, setTemplate] = useState("");
  const change = (values: Partial<Config>) => {
    setDraft({ ...draft, ...values });
    setError("");
    setStatus("");
  };
  const apply = () => {
    try {
      const config = validateConfig(draft);
      setError("");
      start(() =>
        router.push(analysisUrl(config) + (id ? "&saved=" + id : ""), {
          scroll: false,
        }),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Invalid report configuration.",
      );
    }
  };
  async function write(
    action: "save" | "delete",
    deleteId?: string,
    copy = false,
  ) {
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const config =
        action === "save"
          ? validateConfig(
              copy
                ? { ...draft, name: draft.name.slice(0, 90) + " copy" }
                : draft,
            )
          : undefined;
      if (config) encode(config);
      const response = await fetch("/api/analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          id: deleteId ?? (copy ? undefined : id),
          config,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      if (action === "delete") {
        if (deleteId === id) setId(undefined);
        setStatus("Configuration deleted.");
        router.refresh();
      } else {
        setId(result.id);
        setStatus("Configuration saved.");
        router.replace(path + "?saved=" + result.id, { scroll: false });
        router.refresh();
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The saved configuration could not be updated.",
      );
    } finally {
      setSaving(false);
    }
  }
  function useTemplate() {
    const t = templates.find((x) => x.name === template);
    if (!t) return;
    setId(undefined);
    setDraft({
      ...defaultConfig,
      kind: t.group ? "report" : "search",
      name: t.name,
      groups: t.group ? [t.group] : [],
      metrics:
        t.metric && t.metric !== "hands" ? ["hands", t.metric] : ["hands"],
      viz: t.group === "starting" ? "heatmap" : "table",
      sample: t.condition
        ? {
            ...defaultSample,
            filter: {
              join: "and",
              nodes: [
                { field: t.condition[0], op: "eq", values: [t.condition[1]] },
              ],
            },
          }
        : defaultSample,
      compare: t.compare ? { ...defaultSample } : undefined,
    });
    setError("");
    setStatus("Template loaded. Apply filters to run it.");
  }
  function columnMove(column: Column, delta: number) {
    const next = [...draft.columns],
      index = next.indexOf(column);
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    change({ columns: next });
  }
  function choice<T extends string>(
    label: string,
    value: T,
    options: readonly [T, string][],
    select: (v: T) => void,
  ) {
    return (
      <label className="grid min-w-0 gap-1 text-xs">
        {label}
        <select
          className={field}
          aria-label={label}
          value={value}
          onChange={(e) => select(e.target.value as T)}
        >
          {options.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="min-w-0 space-y-3">
        <details
          open
          className="space-y-2 rounded-lg border border-border bg-card p-3"
        >
          <summary className="cursor-pointer text-sm font-semibold">
            Filters
          </summary>
          {choice(
            "Sample A statistical basis",
            draft.sample.population,
            [
              ["representative", "Representative imported"],
              ["descriptive", "Descriptive, includes selective"],
            ],
            (population) => change({ sample: { ...draft.sample, population } }),
          )}
          <FilterBuilder
            group={draft.sample.filter}
            options={options}
            update={(filter) => change({ sample: { ...draft.sample, filter } })}
          />
          <div className="flex flex-wrap gap-1.5">
            <button
              className={primary}
              type="button"
              onClick={apply}
              disabled={loading}
            >
              {loading ? "Applying…" : "Apply filters"}
            </button>
            <button
              className={button}
              type="button"
              onClick={() =>
                change({
                  sample: { ...draft.sample, filter: defaultSample.filter },
                  compare: undefined,
                })
              }
            >
              Clear filters
            </button>
            <button
              className={button}
              type="button"
              onClick={() => {
                setId(undefined);
                setDraft(defaultConfig);
                setError("");
                setStatus("Defaults restored. Apply filters to run them.");
              }}
            >
              Reset defaults
            </button>
          </div>
        </details>
        <details className="space-y-2 rounded-lg border border-border bg-card p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Compare samples
          </summary>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={Boolean(draft.compare)}
              onChange={(e) =>
                change({
                  compare: e.target.checked ? defaultSample : undefined,
                })
              }
            />{" "}
            Enable sample B
          </label>
          {draft.compare && (
            <>
              {choice(
                "Sample B statistical basis",
                draft.compare.population,
                [
                  ["representative", "Representative imported"],
                  ["descriptive", "Descriptive, includes selective"],
                ],
                (population) =>
                  change({ compare: { ...draft.compare!, population } }),
              )}
              <FilterBuilder
                group={draft.compare.filter}
                options={options}
                update={(filter) =>
                  change({ compare: { ...draft.compare!, filter } })
                }
              />
              <button
                className={primary}
                type="button"
                onClick={apply}
                disabled={loading}
              >
                Apply comparison
              </button>
            </>
          )}
        </details>
        <details className="space-y-2 rounded-lg border border-border bg-card p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Saved configurations
          </summary>
          <p className="text-xs text-muted-foreground">
            Saved views recompute using the latest active revisions.
          </p>
          {saved.length ? (
            <ul className="space-y-2">
              {[...saved]
                .sort(
                  (a, b) =>
                    Number((b.definition as Config)?.favorite === true) -
                    Number((a.definition as Config)?.favorite === true),
                )
                .map((item) => (
                  <li
                    key={item.id}
                    className="min-w-0 space-y-1 border-b border-border pb-2 text-xs"
                  >
                    <Link
                      prefetch={false}
                      className="break-words text-primary underline"
                      href={path + "?saved=" + item.id}
                    >
                      {(item.definition as Config)?.favorite === true
                        ? "★ "
                        : ""}
                      {item.name}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        className="text-primary underline"
                        href={"/api/analysis?export=config&id=" + item.id}
                      >
                        JSON
                      </a>
                      <button
                        className={button}
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          if (window.confirm("Delete " + item.name + "?"))
                            void write("delete", item.id);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-xs">No saved configurations yet.</p>
          )}
        </details>
        <details className="space-y-2 rounded-lg border border-border bg-card p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Review templates
          </summary>
          {choice(
            "Template",
            template,
            [
              ["", "Choose a template"],
              ...templates.map((t) => [t.name, t.name] as [string, string]),
            ],
            setTemplate,
          )}
          <button
            className={button}
            type="button"
            disabled={!template}
            onClick={useTemplate}
          >
            Load template
          </button>
          <Link
            href="/hand-history?status=partial"
            className="block text-xs text-primary underline"
          >
            Incomplete hand records
          </Link>
        </details>
      </aside>
      <div className="min-w-0 space-y-4">
        <section
          className="space-y-3 rounded-lg border border-border bg-card p-3"
          aria-label="Configure analysis"
        >
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <label className="grid min-w-0 gap-1 text-xs">
              Report or search name
              <input
                maxLength={100}
                value={draft.name}
                onChange={(e) => change({ name: e.target.value })}
                className={field}
              />
            </label>
            {choice(
              "Workspace",
              draft.kind,
              [
                ["search", "Hand Explorer"],
                ["report", "Custom report"],
              ],
              (kind) => change({ kind }),
            )}
          </div>
          <label className="grid gap-1 text-xs">
            Description
            <input
              maxLength={500}
              value={draft.description}
              onChange={(e) => change({ description: e.target.value })}
              className={field}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={draft.favorite}
                onChange={(e) => change({ favorite: e.target.checked })}
              />{" "}
              Favorite
            </label>
            <button
              className={primary}
              type="button"
              onClick={apply}
              disabled={loading}
            >
              {loading ? "Running…" : "Run analysis"}
            </button>
            <button
              className={button}
              type="button"
              disabled={saving}
              onClick={() => void write("save")}
            >
              {id
                ? "Save changes"
                : draft.kind === "search"
                  ? "Save search"
                  : "Save report"}
            </button>
            {id && (
              <button
                className={button}
                type="button"
                disabled={saving}
                onClick={() => void write("save", undefined, true)}
              >
                Duplicate
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {status && (
            <p role="status" className="text-sm text-muted-foreground">
              {status}
            </p>
          )}
          <details className="space-y-2">
            <summary className="cursor-pointer text-sm text-primary">
              Grouping, metrics and columns
            </summary>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {choice<Dimension | "">(
                "Primary grouping",
                draft.groups[0] ?? "",
                [
                  ["", "None"],
                  ...(Object.entries(dimensions) as [Dimension, string][]),
                ],
                (value) =>
                  change({
                    groups: value
                      ? [
                          value,
                          ...draft.groups.slice(1).filter((g) => g !== value),
                        ]
                      : [],
                    viz: "table",
                  }),
              )}
              {choice<Dimension | "">(
                "Secondary grouping",
                draft.groups[1] ?? "",
                [
                  ["", "None"],
                  ...(
                    Object.entries(dimensions) as [Dimension, string][]
                  ).filter(([g]) => g !== draft.groups[0]),
                ],
                (value) =>
                  draft.groups[0] &&
                  change({
                    groups: value
                      ? [draft.groups[0], value]
                      : [draft.groups[0]],
                    viz: "table",
                  }),
              )}
              {choice(
                "Visualization",
                draft.viz,
                [
                  ["table", "Data table"],
                  ...(draft.groups.length === 1
                    ? [["bar", "Bar chart"] as const]
                    : []),
                  ...(draft.groups.length === 1 &&
                  ["month", "day"].includes(draft.groups[0])
                    ? [["line", "Time series"] as const]
                    : []),
                  ...(draft.groups.length === 2 || draft.compare
                    ? [["comparison", "Grouped comparison"] as const]
                    : []),
                  ...(draft.groups.length === 1 &&
                  draft.groups[0] === "starting"
                    ? [["heatmap", "Starting-hand heatmap"] as const]
                    : []),
                ].map(([v, t]) => [v, t] as [Config["viz"], string]),
                (viz) => change({ viz }),
              )}
              {choice(
                "Hand sorting",
                draft.sort,
                [
                  ["date_desc", "Newest first"],
                  ["date_asc", "Oldest first"],
                  ["net_desc", "Highest net within unit"],
                  ["net_asc", "Lowest net within unit"],
                ],
                (sort) => change({ sort }),
              )}
              {choice(
                "Group sorting",
                draft.groupSort,
                [
                  ["label", "Label"],
                  ["hands_desc", "Most hands"],
                  ["metric_desc", "Leading metric"],
                ],
                (groupSort) => change({ groupSort }),
              )}
            </div>
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold">Metrics</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {(
                  Object.entries(metrics) as [
                    Metric,
                    (typeof metrics)[Metric],
                  ][]
                ).map(([key, m]) => (
                  <label
                    key={key}
                    title={m.description}
                    className="flex items-center gap-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={draft.metrics.includes(key)}
                      onChange={(e) =>
                        change({
                          metrics: e.target.checked
                            ? [...draft.metrics, key]
                            : draft.metrics.filter((k) => k !== key),
                        })
                      }
                    />
                    {m.title}
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Charts and metric sorting use the first selected metric. Select
                it first to change the leading metric.
              </p>
            </fieldset>
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold">Result columns</legend>
              <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ...draft.columns,
                  ...(Object.keys(columns) as Column[]).filter(
                    (c) => !draft.columns.includes(c),
                  ),
                ].map((key) => (
                  <div key={key} className="flex items-center gap-1 text-xs">
                    <label className="flex flex-1 items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.columns.includes(key)}
                        onChange={(e) =>
                          change({
                            columns: e.target.checked
                              ? [...draft.columns, key]
                              : draft.columns.filter((c) => c !== key),
                          })
                        }
                      />
                      {columns[key]}
                    </label>
                    {draft.columns.includes(key) && (
                      <>
                        <button
                          type="button"
                          aria-label={"Move " + columns[key] + " earlier"}
                          className={button}
                          onClick={() => columnMove(key, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={"Move " + columns[key] + " later"}
                          className={button}
                          onClick={() => columnMove(key, 1)}
                        >
                          ↓
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </fieldset>
          </details>
        </section>
        {children}
      </div>
    </div>
  );
}
