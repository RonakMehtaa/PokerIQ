import { getSection } from "@/components/workspace/sections";

export function isWorkspacePath(path: string) {
  if (path === "/" || path === "/hand-lab") return true;
  if (!/^\/[a-zA-Z0-9-]+(?:\/[a-zA-Z0-9-]+)*$/.test(path)) return false;
  return Boolean(getSection(path.split("/")[1]));
}

export function safeWorkspacePath(path: unknown): string {
  return typeof path === "string" && path.length <= 240 && isWorkspacePath(path)
    ? path
    : "/";
}
