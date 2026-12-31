import {
  defaultConfig,
  effectiveServices,
  type ControlState,
  type OptionalService,
} from "./model";
import { readControl } from "./store";

const TTL = 5000;
let cached: { until: number; value: ControlState } | undefined;
let pending: Promise<ControlState> | undefined;
export function invalidateControls() {
  cached = undefined;
}
export async function controlState(): Promise<ControlState> {
  if (cached && cached.until > Date.now()) return withEnvironment(cached.value);
  pending ??= (async () => {
    let value: ControlState;
    try {
      const result = await readControl();
      value = {
        ...result,
        store: process.env.OPS_DATABASE_URL ? "ready" : "unconfigured",
        forced: false,
        effective: effectiveServices(result.config, {}),
      };
    } catch {
      // Do not silently reopen optional services after a failed read.
      const config = { ...defaultConfig, mode: "essential" as const };
      value = {
        config,
        revision: 0,
        updatedAt: null,
        store: "unavailable",
        forced: false,
        effective: effectiveServices(config, {}),
      };
    }
    cached = { until: Date.now() + TTL, value };
    return value;
  })().finally(() => {
    pending = undefined;
  });
  return withEnvironment(await pending);
}
function withEnvironment(state: ControlState): ControlState {
  return {
    ...state,
    forced: !!(process.env.OPS_FORCE_MODE || process.env.OPS_DISABLED_SERVICES),
    effective: effectiveServices(state.config),
  };
}
export async function optionalServiceEnabled(service: OptionalService) {
  return (await controlState()).effective[service];
}
export async function optionalServiceResponse(service: OptionalService) {
  if (await optionalServiceEnabled(service)) return null;
  return Response.json(
    {
      success: false,
      message: "This optional service is temporarily paused. Try again later.",
    },
    {
      status: 503,
      headers: { "Retry-After": "60", "Cache-Control": "no-store" },
    },
  );
}
