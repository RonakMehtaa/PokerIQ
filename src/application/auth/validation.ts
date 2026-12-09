export function readText(form: FormData, name: string) {
  const entry = form.get(name);
  return typeof entry === "string" ? entry : "";
}

export function readEmail(form: FormData) {
  const email = readText(form, "email").trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

export function readNewPassword(form: FormData) {
  const password = readText(form, "password");
  if (password.length < 12 || password.length > 72) {
    return { error: "Use a password between 12 and 72 characters." } as const;
  }
  if (password !== readText(form, "confirmPassword")) {
    return { error: "The passwords do not match." } as const;
  }
  return { password } as const;
}
