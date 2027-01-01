import { opsAccess, privateHeaders, sameOrigin } from "@/lib/ops/auth";
import { readBody } from "@/lib/ops/body";
import { collectObservations } from "@/lib/ops/collect";
import { alertsFor, changeSchema } from "@/lib/ops/model";
import { controlState, invalidateControls } from "@/lib/ops/runtime";
import { Conflict, readAudit, writeControl } from "@/lib/ops/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: privateHeaders });
export async function GET(req: Request) {
  const access = await opsAccess(req);
  if (!access.read)
    return json(
      { error: "Organizer access is not configured for this session." },
      403,
    );
  const [control, observations] = await Promise.all([
    controlState(),
    collectObservations(),
  ]);
  let audit;
  try {
    audit = await readAudit();
  } catch {
    audit = null;
  }
  const alerts = alertsFor(
    observations.metrics,
    observations.capabilities,
    control.config.thresholds,
  );
  for (const integration of observations.integrations)
    if (integration.status === "unavailable")
      alerts.push({
        key: integration.key,
        severity: "warning",
        title: "Provider integration needs attention",
        detail: integration.detail,
      });
  if (control.store === "unavailable")
    alerts.unshift({
      key: "control",
      severity: "critical",
      title: "Control store unavailable",
      detail:
        "Optional services are paused. Core routes remain enabled. Restore the independent store before editing controls.",
    });
  if (observations.telemetry === "unavailable")
    alerts.push({
      key: "telemetry",
      severity: "warning",
      title: "Telemetry adapter unavailable",
      detail:
        "Provider usage and costs from this adapter could not be refreshed. Check adapter configuration.",
    });
  return json({ control, observations, alerts, audit, canWrite: access.write });
}
export async function PUT(req: Request) {
  const access = await opsAccess(req);
  if (!access.write || !access.actorId)
    return json({ error: "Enrolled administrators only." }, 403);
  if (!sameOrigin(req))
    return json(
      { error: "Request origin was not accepted. Configure OPS_ORIGIN." },
      403,
    );
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return json({ error: "JSON required." }, 415);
  let text;
  try {
    text = await readBody(req);
  } catch {
    return json({ error: "Request could not be read or is too large." }, 413);
  }
  let parsed;
  try {
    parsed = changeSchema.safeParse(JSON.parse(text));
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (!parsed.success)
    return json(
      {
        error:
          "Invalid controls. Check thresholds and add a reason of 8–240 characters.",
      },
      400,
    );
  try {
    const revision = await writeControl(parsed.data, access.actorId);
    invalidateControls();
    return json({ revision, control: await controlState() });
  } catch (error) {
    if (error instanceof Conflict) return json({ error: error.message }, 409);
    return json(
      {
        error:
          "Control change was not saved. Check the independent control store and audit permissions.",
      },
      503,
    );
  }
}
