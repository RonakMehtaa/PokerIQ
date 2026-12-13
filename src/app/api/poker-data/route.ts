import {
  boundedBytes,
  importContext,
  importResponse,
  responseJson,
} from "@/application/poker/imports/http";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import { jsonEvidence } from "@/data/supabase/hand-repository";

export const maxDuration = 30;

function failure(code: string | undefined): never {
  if (code === "P0002")
    throw new ImportError(404, "data_scope", "That selection is unavailable.");
  if (code === "40001" || code === "55000")
    throw new ImportError(
      409,
      "data_changed",
      "The account changed. Review the affected records again.",
    );
  if (code === "22023")
    throw new ImportError(
      400,
      "data_confirmation",
      "Check the deletion scope and confirmation.",
    );
  throw new ImportError(
    503,
    "data_cleanup",
    "Cleanup was interrupted. Resume from Data Management.",
  );
}

export function GET(request: Request) {
  return importResponse(async () => {
    const { supabase } = await importContext(request);
    const { data, error } = await supabase.rpc("poker_data_preview", {});
    if (error) failure(error.code);
    return responseJson(data);
  });
}

export function POST(request: Request) {
  return importResponse(async () => {
    const { supabase } = await importContext(request);
    const raw = await boundedBytes(request, 8192);
    let body: {
      action?: unknown;
      id?: unknown;
      scope?: unknown;
      target?: unknown;
      confirmation?: unknown;
      impact?: unknown;
    };
    try {
      body = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      return responseJson({ message: "Invalid Data Management request." }, 400);
    }
    if (!body || typeof body !== "object")
      return responseJson({ message: "Invalid Data Management request." }, 400);
    if (body.action === "step" && isUuid(body.id)) {
      const { data, error } = await supabase.rpc(
        "advance_poker_data_operation",
        { p_operation: body.id },
      );
      if (error) failure(error.code);
      const result = data as unknown as {
        operation: unknown;
        objects?: {
          bucket: "hand-history-originals" | "pokeriq-archives";
          path: string;
        }[];
      };
      for (const bucket of [
        "hand-history-originals",
        "pokeriq-archives",
      ] as const) {
        const names = result.objects
          ?.filter((row) => row.bucket === bucket)
          .map((row) => row.path);
        if (names?.length) {
          const deletion = await supabase.storage.from(bucket).remove(names);
          if (deletion.error) failure(undefined);
        }
      }
      return responseJson({ operation: result.operation });
    }
    if (
      typeof body.scope !== "string" ||
      (body.target != null && !isUuid(body.target))
    )
      return responseJson({ message: "Choose a valid deletion scope." }, 400);
    const args = {
      p_scope: body.scope,
      ...(body.target ? { p_target: body.target } : {}),
    };
    if (body.action === "preview") {
      const { data, error } = await supabase.rpc("poker_data_preview", args);
      if (error) failure(error.code);
      return responseJson(data);
    }
    if (body.action === "start" && typeof body.confirmation === "string") {
      const { data, error } = await supabase.rpc("start_poker_data_operation", {
        ...args,
        p_target: args.p_target ?? (null as unknown as string),
        p_confirmation: body.confirmation,
        p_preview: jsonEvidence(body.impact ?? null),
      });
      if (error) failure(error.code);
      return responseJson({ id: data });
    }
    return responseJson({ message: "Invalid Data Management action." }, 400);
  });
}
