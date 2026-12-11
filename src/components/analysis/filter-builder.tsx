"use client";
import { useId, useState, useSyncExternalStore } from "react";
import { Plus, X } from "lucide-react";
import { inputClass } from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";
import {
  actions,
  allowedOps,
  fields,
  operators,
  streets,
  type Condition,
  type Group,
  type FilterOptions,
  type Node,
  type Operator,
  type Sequence,
  type Step,
} from "@/application/poker/analysis/model";

const fieldClass = inputClass + " min-h-9";
const button = buttonVariants("outline", "min-h-9 px-2 text-xs scroll-mt-20");
const fieldEntries = Object.entries(fields);
const subscribe = () => () => {};
const ready = () => true;
const serverReady = () => false;
const categories = [...new Set(fieldEntries.map(([, f]) => f.category))];
const initialCondition: Condition = {
  field: "source",
  op: "eq",
  values: ["import"],
};
const initialStep: Step = { street: "flop", actor: "hero", action: "check" };

function ConditionEditor({
  node,
  update,
  options,
}: {
  node: Condition;
  options: FilterOptions;
  update: (value: Condition) => void;
}) {
  const [search, setSearch] = useState("");
  const valuesId = useId();
  const f = fields[node.field];
  const available =
    f.choices?.map((value) => ({ value, label: value.replaceAll("_", " ") })) ??
    options[node.field] ??
    [];
  const choices = [
    ...available,
    ...node.values
      .filter(
        (value) => value && !available.some((choice) => choice.value === value),
      )
      .map((value) => ({ value, label: value })),
  ];
  const selectable = available.length > 0 || !!f.choices;
  const count =
    node.op === "range"
      ? 2
      : node.op === "known" || node.op === "unknown"
        ? 0
        : 1;
  const multiple = node.op === "in" || node.op === "not_in";
  function changeField(key: string) {
    const next = fields[key],
      op = allowedOps(next.type)[0];
    update({
      field: key,
      op,
      values: [next.choices?.[0] ?? options[key]?.[0]?.value ?? ""],
      ...(next.monetary ? { unit: "USD:2" } : {}),
    });
  }
  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search fields"
        aria-label="Search filter fields"
        className={fieldClass}
      />
      <select
        aria-label="Filter field"
        className={fieldClass}
        value={node.field}
        onChange={(e) => changeField(e.target.value)}
      >
        {categories.map((category) => {
          const matches = fieldEntries.filter(
            ([key, entry]) =>
              entry.category === category &&
              (key === node.field ||
                entry.title
                  .toLowerCase()
                  .includes(search.trim().toLowerCase())),
          );
          return matches.length ? (
            <optgroup key={category} label={category}>
              {matches.map(([key, entry]) => (
                <option key={key} value={key}>
                  {entry.title}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
      <select
        aria-label="Filter operator"
        className={fieldClass}
        value={node.op}
        onChange={(e) => {
          const op = e.target.value as Operator;
          const values =
            op === "known" || op === "unknown"
              ? []
              : op === "range"
                ? [node.values[0] ?? "", node.values[1] ?? ""]
                : [node.values[0] ?? f.choices?.[0] ?? ""];
          update({ ...node, op, values });
        }}
      >
        {allowedOps(f.type).map((op) => (
          <option key={op} value={op}>
            {operators[op]}
          </option>
        ))}
      </select>
      {count > 0 && f.monetary && (
        <label className="grid gap-1 text-xs">
          Currency and scale
          <input
            className={fieldClass}
            aria-label="Currency and scale"
            placeholder="USD:2"
            value={node.unit ?? ""}
            onChange={(e) =>
              update({ ...node, unit: e.target.value.toUpperCase() })
            }
          />
        </label>
      )}
      {count > 0 && multiple && selectable ? (
        <fieldset className="max-h-32 space-y-1 overflow-auto rounded border border-border p-2">
          <legend className="px-1 text-xs">Filter values</legend>
          {choices.map(({ value: choice, label: title }) => (
            <label key={choice} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={node.values.includes(choice)}
                onChange={(e) =>
                  update({
                    ...node,
                    values: e.target.checked
                      ? [...node.values, choice]
                      : node.values.filter((v) => v !== choice),
                  })
                }
              />
              {title}
            </label>
          ))}
        </fieldset>
      ) : count > 0 && multiple ? (
        <label className="grid gap-1 text-xs">
          Values separated by commas
          <input
            className={fieldClass}
            value={node.values.join(",")}
            onChange={(e) =>
              update({ ...node, values: e.target.value.split(",") })
            }
          />
        </label>
      ) : (
        Array.from({ length: count }, (_, i) => {
          const label =
            count === 2 ? (i === 0 ? "From" : "Through") : "Filter value";
          const change = (value: string) =>
            update({
              ...node,
              values: Array.from({ length: count }, (_, j) =>
                j === i ? value : (node.values[j] ?? ""),
              ),
            });
          return (
            <label key={i} className="grid gap-1 text-xs">
              {label}
              {selectable ? (
                <select
                  value={node.values[i] ?? ""}
                  onChange={(e) => change(e.target.value)}
                  className={fieldClass}
                >
                  <option value="">Select value</option>
                  {choices.map(({ value: choice, label: title }) => (
                    <option key={choice} value={choice}>
                      {title}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={node.values[i] ?? ""}
                  onChange={(e) => change(e.target.value)}
                  list={node.field === "hole" ? valuesId : undefined}
                  type={f.type === "date" ? "date" : "text"}
                  inputMode={f.type === "number" ? "decimal" : undefined}
                  placeholder={
                    node.field === "hole"
                      ? "Ah Kd"
                      : node.field.endsWith("_cards")
                        ? "Ah"
                        : f.monetary
                          ? "12.50"
                          : undefined
                  }
                  maxLength={120}
                  className={fieldClass}
                />
              )}
            </label>
          );
        })
      )}
      {node.field === "hole" && (
        <datalist id={valuesId}>
          <option value="Ah Ad" />
          <option value="As Ks" />
          <option value="Qs Jh" />
        </datalist>
      )}
    </div>
  );
}

function SequenceEditor({
  node,
  update,
}: {
  node: Sequence;
  update: (value: Sequence) => void;
}) {
  const change = (index: number, step: Step) =>
    update({
      ...node,
      sequence: node.sequence.map((s, i) => (i === index ? step : s)),
    });
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <p className="text-sm font-medium">Recorded sequence</p>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={node.consecutive}
          onChange={(e) => update({ ...node, consecutive: e.target.checked })}
        />{" "}
        Consecutive betting decisions
      </label>
      {node.sequence.map((step, i) => (
        <div key={i} className="grid grid-cols-2 items-center gap-1">
          <select
            aria-label={"Street for step " + (i + 1)}
            className={fieldClass}
            value={step.street}
            onChange={(e) =>
              change(i, { ...step, street: e.target.value as Step["street"] })
            }
          >
            {streets.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label={"Actor for step " + (i + 1)}
            className={fieldClass}
            value={step.actor}
            onChange={(e) =>
              change(i, { ...step, actor: e.target.value as Step["actor"] })
            }
          >
            {["hero", "opponent", "any"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label={"Action for step " + (i + 1)}
            className={fieldClass}
            value={step.action}
            onChange={(e) =>
              change(i, { ...step, action: e.target.value as Step["action"] })
            }
          >
            {actions.map((s) => (
              <option key={s} value={s}>
                {s.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          {node.sequence.length > 2 && (
            <button
              type="button"
              className={button}
              onClick={() =>
                update({
                  ...node,
                  sequence: node.sequence.filter((_, at) => at !== i),
                })
              }
            >
              Remove step
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        className={button}
        disabled={node.sequence.length >= 5}
        onClick={() =>
          update({
            ...node,
            sequence: [
              ...node.sequence,
              { ...initialStep, street: node.sequence.at(-1)!.street },
            ],
          })
        }
      >
        Add step
      </button>
    </div>
  );
}

export function FilterBuilder({
  group,
  update,
  options,
  depth = 1,
}: {
  group: Group;
  options: FilterOptions;
  update: (group: Group) => void;
  depth?: number;
}) {
  const add = (node: Node) =>
    update({ ...group, nodes: [...group.nodes, node] });
  const set = (at: number, node: Node) =>
    update({
      ...group,
      nodes: group.nodes.map((n, i) => (i === at ? node : n)),
    });
  const hydrated = useSyncExternalStore(subscribe, ready, serverReady);
  const full = !hydrated || group.nodes.length >= 12 || depth === 4;
  return (
    <fieldset
      className={
        "min-w-0 space-y-2 " +
        (depth === 1 ? "" : "rounded-md border-l border-border pl-2")
      }
    >
      <legend className="sr-only">
        {depth === 1 ? "Filter conditions" : "Nested filter group"}
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Group match mode"
          value={group.join}
          onChange={(e) =>
            update({ ...group, join: e.target.value as Group["join"] })
          }
          className={fieldClass + " max-w-44"}
        >
          <option value="and">All conditions (AND)</option>
          <option value="or">Any condition (OR)</option>
        </select>
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={Boolean(group.not)}
            onChange={(e) => update({ ...group, not: e.target.checked })}
          />{" "}
          Negate group
        </label>
      </div>
      {group.nodes.map((node, i) => (
        <div
          key={i}
          className="flex min-w-0 items-start gap-1.5 rounded bg-muted/30 p-1.5"
        >
          {"join" in node ? (
            <div className="min-w-0 flex-1">
              <FilterBuilder
                group={node}
                options={options}
                update={(n) => set(i, n)}
                depth={depth + 1}
              />
            </div>
          ) : "sequence" in node ? (
            <SequenceEditor node={node} update={(n) => set(i, n)} />
          ) : (
            <ConditionEditor
              options={options}
              node={node}
              update={(n) => set(i, n)}
            />
          )}
          <button
            type="button"
            className={button}
            aria-label={"Remove condition " + (i + 1)}
            onClick={() =>
              update({
                ...group,
                nodes: group.nodes.filter((_, at) => at !== i),
              })
            }
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={button}
          disabled={full}
          onClick={() => add(initialCondition)}
        >
          <Plus className="size-3" /> Condition
        </button>
        <button
          type="button"
          className={button}
          disabled={full || depth >= 3}
          onClick={() => add({ join: "and", nodes: [initialCondition] })}
        >
          Add group
        </button>
        <button
          type="button"
          className={button}
          disabled={full}
          onClick={() =>
            add({
              consecutive: true,
              sequence: [
                initialStep,
                { street: "flop", actor: "opponent", action: "bet" },
              ],
            })
          }
        >
          Add sequence
        </button>
      </div>
    </fieldset>
  );
}
