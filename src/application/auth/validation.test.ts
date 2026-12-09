import { describe, expect, it } from "vitest";
import { safeWorkspacePath } from "./destinations";
import { readEmail, readNewPassword } from "./validation";

describe("authentication inputs", () => {
  it.each([
    "//outside.example",
    "https://outside.example",
    "/\\outside.example",
    "/%2f%2foutside.example",
    "/auth/callback",
    "/login",
    "/sessions?next=//outside.example",
    "/reports/../login",
    undefined,
  ])("rejects untrusted return destination %s", (value) =>
    expect(safeWorkspacePath(value)).toBe("/"),
  );

  it("accepts known workspace destinations", () => {
    expect(safeWorkspacePath("/sessions")).toBe("/sessions");
    expect(safeWorkspacePath("/settings")).toBe("/settings");
  });

  it("checks email and does not trim passwords", () => {
    const form = new FormData();
    form.set("email", " person@example.com ");
    form.set("password", " 12 characters ");
    form.set("confirmPassword", " 12 characters ");
    expect(readEmail(form)).toBe("person@example.com");
    expect(readNewPassword(form)).toEqual({ password: " 12 characters " });
    form.set("confirmPassword", "12 characters");
    expect(readNewPassword(form)).toHaveProperty("error");
    form.set("email", "not-an-email");
    expect(readEmail(form)).toBeNull();
  });
});
