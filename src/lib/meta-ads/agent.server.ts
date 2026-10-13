import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { agentAvailability, runMetaAdvisor } from "./runtime";
import { META_AGENT_INSTRUCTIONS } from "./instructions";

export const metaAgentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => agentAvailability(process.env, context.userId));

export const askMetaAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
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
  .handler(async ({ data, context }) =>
    runMetaAdvisor({
      env: process.env,
      userId: context.userId,
      messages: data.messages,
      instructions: META_AGENT_INSTRUCTIONS,
    }),
  );
