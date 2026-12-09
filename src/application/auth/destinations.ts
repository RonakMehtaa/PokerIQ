import { getSection } from "@/components/workspace/sections";

export function isWorkspacePath(path: string) {
  return (
    path === "/" || (path.startsWith("/") && Boolean(getSection(path.slice(1))))
  );
}

export function safeWorkspacePath(path: unknown): string {
  return typeof path === "string" && isWorkspacePath(path) ? path : "/";
}
