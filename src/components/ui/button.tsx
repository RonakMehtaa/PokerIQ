import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-md px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/85",
        outline: "border border-border bg-card text-foreground hover:bg-accent",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function buttonVariants(
  variant?: "default" | "outline",
  className?: string,
) {
  return cn(button({ variant }), className);
}
