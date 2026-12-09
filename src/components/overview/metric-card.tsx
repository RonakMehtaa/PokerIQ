import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { resultTone } from "./format";

export function MetricCard({
  label,
  value,
  result,
}: {
  label: string;
  value: string;
  result?: number;
}) {
  return (
    <Card aria-label={label} className="px-3.5 py-2.5 sm:px-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-lg font-semibold tracking-tight tabular-nums sm:text-xl",
          result !== undefined && resultTone(result),
        )}
      >
        {value}
      </p>
    </Card>
  );
}
