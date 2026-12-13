import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import type { PokerClient } from "@/data/supabase/hand-repository";
import { LiveRepository } from "@/data/supabase/live-repository";
import { boundedBytes, responseJson } from "@/application/poker/imports/http";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import { object } from "@/application/poker/live/validation";

async function repo(request: Request) {
  const config = getAuthConfig();
  if (!config)
    throw new ImportError(
      503,
      "unavailable",
      "Live Poker is unavailable in this environment.",
    );
  if (
    request.method !== "GET" &&
    request.headers.get("origin") !== config.origin
  )
    throw new ImportError(
      403,
      "origin",
      "Submit changes from the PokerIQ workspace.",
    );
  const client = await createSupabaseServerClient(config, true);
  const claims = await client.auth.getClaims();
  if (claims.error || !isUuid(claims.data?.claims.sub))
    throw new ImportError(401, "unauthorized", "Sign in to use Live Poker.");
  return {
    store: new LiveRepository(client),
    owner: claims.data.claims.sub,
    client,
  };
}
async function offlineGeneration(client: PokerClient) {
  const { data, error } = await client
    .from("poker_data_generations")
    .select("generation")
    .maybeSingle();
  if (error) throw error;
  return data?.generation ?? null;
}
function id(value: unknown) {
  if (!isUuid(value))
    throw new ImportError(
      400,
      "live_id",
      "The session or hand reference is invalid.",
    );
  return value;
}
async function respond(action: () => Promise<unknown>) {
  const reference = crypto.randomUUID();
  const finish = (response: Response) => {
    response.headers.set("X-PokerIQ-Request", reference);
    return response;
  };
  try {
    return finish(responseJson(await action()));
  } catch (error) {
    if (error instanceof RangeError || error instanceof SyntaxError)
      return finish(
        responseJson(
          { message: "Check the entered values and try again." },
          400,
        ),
      );
    if (error instanceof ImportError && error.status < 500)
      return finish(responseJson({ message: error.message }, error.status));
    console.error(
      JSON.stringify({
        event: "live_poker_unavailable",
        request: reference,
        status: 503,
      }),
    );
    return finish(
      responseJson(
        {
          message:
            "Live Poker is temporarily unavailable. Your draft is still available. Reference " +
            reference.slice(0, 8) +
            ".",
        },
        503,
      ),
    );
  }
}
export function GET(request: Request) {
  return respond(async () => {
    const { store, client } = await repo(request);
    const query = new URL(request.url).searchParams;
    if (query.get("offline") === "1")
      return { generation: await offlineGeneration(client) };
    const session = query.get("session");
    return session ? store.recent(id(session)) : store.list();
  });
}
export function POST(request: Request) {
  return respond(async () => {
    const { store, owner, client } = await repo(request);
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      throw new ImportError(415, "live_type", "Expected a workspace form.");
    const body = object(
      JSON.parse(new TextDecoder().decode(await boundedBytes(request, 32_768))),
    );
    if (
      body.offlineOwner !== undefined &&
      (body.action !== "save" || body.offlineOwner !== owner)
    )
      throw new ImportError(
        403,
        "offline_account",
        "Sign in to the account that owns this offline hand.",
      );
    if (body.offlineOwner !== undefined && typeof body.offlineAt !== "string")
      throw new ImportError(
        400,
        "offline_timestamp",
        "Provide the recorded time for this offline hand.",
      );
    if (
      body.offlineOwner !== undefined &&
      (body.offlineGeneration ?? null) !== (await offlineGeneration(client))
    )
      throw new ImportError(
        409,
        "offline_generation",
        "This draft predates the account reset. Export it for review.",
      );
    const offlineAt =
      body.offlineOwner === owner && typeof body.offlineAt === "string"
        ? body.offlineAt
        : undefined;
    const requestId = id(body.request);
    if (
      body.action === "start" &&
      (body.mode === "cash" || body.mode === "tournament")
    )
      return store.start(requestId, body.values, body.mode);
    const session = id(body.session),
      version = body.version;
    if (
      typeof version !== "number" ||
      !Number.isSafeInteger(version) ||
      version < 0
    )
      throw new ImportError(
        400,
        "live_version",
        "Refresh your session and try again.",
      );
    if (body.action === "save")
      return store.save(
        session,
        requestId,
        version,
        id(body.hand),
        body.expected === null ? null : id(body.expected),
        body.values,
        offlineAt,
      );
    return store.update(session, requestId, version, body);
  });
}
