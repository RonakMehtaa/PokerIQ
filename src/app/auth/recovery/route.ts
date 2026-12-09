import type { NextRequest } from "next/server";
import { completeEmailAuth } from "@/application/auth/email-callback";

export function GET(request: NextRequest) {
  return completeEmailAuth(request, "recover");
}
