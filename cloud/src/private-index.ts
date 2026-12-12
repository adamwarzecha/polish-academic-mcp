import upstream from "./index.js";
import type { CloudEnv } from "./env.js";
import { privateGate } from "./private-gate.js";

export default {
  async fetch(request: Request, env: CloudEnv, ctx: ExecutionContext): Promise<Response> {
    const blocked = privateGate(request, env);
    if (blocked) return blocked;
    return upstream.fetch(request, env, ctx);
  },
};
// Deliberately no scheduled handler, no public registration or demo account.
