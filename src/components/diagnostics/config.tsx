"use client";
import { FilterBuilder } from "@/components/analysis/filter-builder";
import { inputClass } from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";
import {
  metrics,
  dimensions,
  type FilterOptions,
  type Sample,
} from "@/application/poker/analysis/model";
import {
  breakdowns,
  categories,
  defaultDiagnostic,
  family,
  sampleWindow,
  type DiagnosticConfig,
} from "@/application/poker/diagnostics/model";
import type { Rate } from "@/domain/poker/diagnostics/definitions";

const button = buttonVariants("outline", "min-h-10");
const confirm = buttonVariants("default", "min-h-10");
function SampleEditor({
  sample,
  title,
  options,
  update,
}: {
  sample: Sample;
  title: string;
  options: FilterOptions;
  update: (sample: Sample) => void;
}) {
  const byDate =
    sample.filter.join === "and" && !sample.filter.not
      ? sample.filter.nodes.find(
          (n) => "field" in n && n.field === "occurred_at" && n.op === "range",
        )
      : undefined;
  const days = byDate && "values" in byDate ? byDate.values : ["", ""];
  function updateDate(at: number, value: string) {
    const values = [...days];
    values[at] = value;
    const node = { field: "occurred_at", op: "range" as const, values };
    update({
      ...sample,
      filter: byDate
        ? {
            ...sample.filter,
            nodes: sample.filter.nodes.map((n) => (n === byDate ? node : n)),
          }
        : {
            join: "and",
            nodes: sample.filter.nodes.length ? [node, sample.filter] : [node],
          },
    });
  }
  return (
    <fieldset className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3">
      <legend className="px-1.5 text-sm font-semibold">{title}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-xs">
          {title} from UTC
          <input
            className={inputClass}
            type="date"
            value={days[0]}
            onChange={(e) => updateDate(0, e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-xs">
          {title} through UTC
          <input
            className={inputClass}
            type="date"
            value={days[1]}
            onChange={(e) => updateDate(1, e.target.value)}
          />
        </label>
      </div>
      <label className="grid gap-1 text-xs">
        {title} sampling basis
        <select
          className={inputClass}
          value={sample.population}
          onChange={(e) =>
            update({
              ...sample,
              population: e.target.value as Sample["population"],
            })
          }
        >
          <option value="representative">Representative imported</option>
          <option value="descriptive">Descriptive recorded hands</option>
        </select>
      </label>
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm text-primary">
          {title} filters
        </summary>
        <FilterBuilder
          group={sample.filter}
          options={options}
          update={(filter) => update({ ...sample, filter })}
        />
      </details>
    </fieldset>
  );
}
export function Configuration({
  config,
  options,
  update,
  run,
  loading,
  cancel,
}: {
  config: DiagnosticConfig;
  options: FilterOptions;
  update: (config: DiagnosticConfig) => void;
  run: () => void;
  loading: boolean;
  cancel: () => void;
}) {
  const keys = family(config);
  const change = (parts: Partial<DiagnosticConfig>) =>
    update({ ...config, ...parts });
  return (
    <section aria-label="Diagnostic sample configuration" className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="grid gap-1 text-xs">
          Diagnostic category
          <select
            className={inputClass}
            value={config.category}
            onChange={(e) =>
              change({
                category: e.target.value as DiagnosticConfig["category"],
                manual: undefined,
                b: config.b ?? defaultDiagnostic().b,
              })
            }
          >
            {Object.entries(categories).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs">
          Reference type
          <select
            className={inputClass}
            value={config.manual ? "manual" : "history"}
            onChange={(e) =>
              change(
                e.target.value === "manual"
                  ? { manual: { metric: keys[0], bp: 5000 }, b: undefined }
                  : { manual: undefined, b: defaultDiagnostic().b },
              )
            }
          >
            <option value="history">Historical cohort</option>
            {keys.length > 0 && (
              <option value="manual">User-defined descriptive value</option>
            )}
          </select>
        </label>
        <button
          type="button"
          className={button}
          onClick={() => {
            const fresh = defaultDiagnostic();
            change({
              a: sampleWindow(
                (fresh.a.filter.nodes[0] as { values: string[] }).values[0],
                (fresh.a.filter.nodes[0] as { values: string[] }).values[1],
                config.a.population,
              ),
              b: fresh.b,
              manual: undefined,
            });
          }}
        >
          Use last 30 days and previous period
        </button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <SampleEditor
          title="Historical sample"
          sample={config.a}
          options={options}
          update={(a) => change({ a })}
        />
        {config.b ? (
          <SampleEditor
            title="Reference sample"
            sample={config.b}
            options={options}
            update={(b) => change({ b })}
          />
        ) : (
          config.manual && (
            <fieldset className="space-y-2 rounded-lg border border-border bg-card p-3">
              <legend className="px-1.5 text-sm font-semibold">
                Descriptive value
              </legend>
              <label className="grid gap-1 text-xs">
                Reference metric
                <select
                  className={inputClass}
                  value={config.manual.metric}
                  onChange={(e) =>
                    change({
                      manual: {
                        metric: e.target.value as Rate,
                        bp: config.manual!.bp,
                      },
                    })
                  }
                >
                  {keys.map((k) => (
                    <option key={k} value={k}>
                      {metrics[k].title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs">
                Reference percentage
                <input
                  className={inputClass}
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={config.manual.bp / 100}
                  onChange={(e) =>
                    change({
                      manual: {
                        metric: config.manual!.metric,
                        bp: Math.round(Number(e.target.value) * 100),
                      },
                    })
                  }
                />
              </label>
              <p className="text-xs text-muted-foreground">
                Only the selected metric is compared with this value. It has no
                sample or uncertainty estimate.
              </p>
            </fieldset>
          )
        )}
      </div>
      <details className="space-y-2 rounded-lg border border-border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Evidence thresholds and breakdown
        </summary>
        <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-5">
          <label className="grid gap-1 text-xs">
            Minimum opportunities per sample
            <input
              className={inputClass}
              type="number"
              min={40}
              max={10000}
              value={config.opportunities}
              onChange={(e) =>
                change({ opportunities: Number(e.target.value) })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            Minimum contributing sessions
            <input
              className={inputClass}
              type="number"
              min={8}
              max={100}
              value={config.sessions}
              onChange={(e) => change({ sessions: Number(e.target.value) })}
            />
          </label>
          <label className="grid gap-1 text-xs">
            Minimum coverage (%)
            <input
              className={inputClass}
              type="number"
              min={60}
              max={100}
              value={config.coverageBp / 100}
              onChange={(e) =>
                change({ coverageBp: Math.round(Number(e.target.value) * 100) })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            Material difference (points)
            <input
              className={inputClass}
              type="number"
              min={1}
              max={50}
              value={config.materialBp / 100}
              onChange={(e) =>
                change({ materialBp: Math.round(Number(e.target.value) * 100) })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            Supporting breakdown
            <select
              className={inputClass}
              value={config.breakdown}
              onChange={(e) =>
                change({
                  breakdown: e.target.value as DiagnosticConfig["breakdown"],
                })
              }
            >
              {breakdowns.map((k) => (
                <option key={k} value={k}>
                  {dimensions[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={confirm}
          disabled={loading}
          onClick={run}
        >
          Run diagnostics
        </button>
        {loading && (
          <button type="button" className={button} onClick={cancel}>
            Cancel diagnostic run
          </button>
        )}
      </div>
    </section>
  );
}
