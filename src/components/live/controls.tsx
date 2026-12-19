"use client";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/utils";
export function Tap({
  selected,
  className,
  ...props
}: ComponentPropsWithoutRef<"button"> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      {...props}
      className={cn(
        "min-h-11 min-w-11 touch-manipulation rounded-md border border-border bg-card px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50",
        selected && "border-primary bg-primary/15 text-primary",
        className,
      )}
    />
  );
}
export const primary = "border-primary bg-primary text-primary-foreground";
const field =
  "min-h-11 w-full min-w-0 scroll-mb-32 rounded-md border border-border bg-background px-3 text-base outline-ring";
export function Field({
  label,
  numeric,
  ...props
}: ComponentPropsWithoutRef<"input"> & { label: string; numeric?: boolean }) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      <span>{label}</span>
      <input
        autoComplete="off"
        {...props}
        inputMode={numeric ? "decimal" : props.inputMode}
        className={field}
      />
    </label>
  );
}
export function Select({
  label,
  children,
  ...props
}: ComponentPropsWithoutRef<"select"> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      <span>{label}</span>
      <select {...props} className={field}>
        {children}
      </select>
    </label>
  );
}
export function Notes({
  label = "Notes",
  value,
  onChange,
}: {
  label?: string;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <textarea
        rows={2}
        className={cn(field, "py-2")}
        maxLength={2000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
