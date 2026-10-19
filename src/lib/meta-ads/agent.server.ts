import { loadOfficialKnowledge } from "./knowledge.server";
import { reserveMetaAgentRequest, settleMetaAgentRequest } from "./budget.server";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createMetaHandler } from "./connection.server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { agentAvailability, runMetaAdvisor, MetaAgentError, metaAgentFailure } from "./runtime";
import { META_AGENT_INSTRUCTIONS } from "./instructions";

export const metaAgentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => agentAvailability(process.env, context.userId));

export const askMetaAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      includeMeta: z.boolean().default(false),
      period: z.enum(["last_7d", "last_30d"]).default("last_7d"),
      messages: z
        .array(
          z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string().trim().min(1).max(4000),
          }),
        )
        .min(1)
        .max(12),
    }),
  )
  .handler(async ({ data, context }) => {
    // No Meta or model calls while AI activation is pending.
    if (!agentAvailability(process.env, context.userId).aiReady)
      return { available: false as const, text: "", sources: [], consultedAt: null };
    const budgetRequest = crypto.randomUUID();
    let stage: "prepare" | "meta" | "advisor" = "prepare";
    try {
      let campaignContext: object | undefined;
      if (data.includeMeta) {
        stage = "meta";
        const request = getRequest();
        const snapshot = await createMetaHandler({
          env: process.env,
          authenticate: async () => context.userId,
        })(
          new Request(new URL("/api/meta-ads/audit", request.url), {
            method: "POST",
            headers: request.headers,
            body: JSON.stringify({
              period: data.period,
              focus: data.messages.at(-1)?.content || "",
            }),
          }),
        );
        const result = await snapshot.json();
        if (!snapshot.ok) throw new MetaAgentError("meta_read_failed", { stage: "prepare" });
        campaignContext = result;
      }
      stage = "prepare";
      const officialKnowledge = await loadOfficialKnowledge();
      stage = "advisor";
      return await runMetaAdvisor({
        env: process.env,
        userId: context.userId,
        messages: data.messages,
        instructions: META_AGENT_INSTRUCTIONS,
        officialKnowledge,
        ...(campaignContext ? { campaignContext } : {}),
        reserveBudget: (amount) =>
          reserveMetaAgentRequest(process.env, context.userId, budgetRequest, amount),
        settleBudget: (used) =>
          settleMetaAgentRequest(process.env, context.userId, budgetRequest, used),
      });
    } catch (error) {
      const failure = metaAgentFailure(
        error instanceof MetaAgentError
          ? error
          : new MetaAgentError(stage === "meta" ? "meta_read_failed" : "preparation_failed", {
              stage: "prepare",
            }),
        budgetRequest,
      );
      // Fixed fields only. Never log exceptions, provider bodies, input, account data or keys.
      console.warn(
        JSON.stringify({
          event: "meta_agent_failure",
          reference: budgetRequest,
          code: failure.error.code,
          ...(error instanceof MetaAgentError ? error.diagnostic : { stage: "prepare" }),
        }),
      );
      return failure;
    }
  });
