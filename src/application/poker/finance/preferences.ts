"use server";
import { cookies } from "next/headers";
import { requireIdentity } from "@/application/auth/session";
import { reportZone, reportZoneCookie } from "./filters";
export async function saveReportZone(form: FormData) {
  await requireIdentity();
  (await cookies()).set(reportZoneCookie, reportZone(form.get("zone")), {
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
