import { useCallback, useEffect, useState } from "react";
import { crmApi } from "./repo";
import { inboxApi, type InboxConversation } from "./inbox-repo";
import type { Opportunity } from "./model";

/** Lectura (sin escrituras) de oportunidades y conversaciones de WhatsApp. */
export function useCrmData() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [inboxError, setInboxError] = useState("");
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    setInboxError("");
    const [o, c] = await Promise.allSettled([crmApi.load(), inboxApi.list()]);
    if (o.status === "fulfilled") setOpportunities(o.value);
    else setError(o.reason instanceof Error ? o.reason.message : "No se pudo cargar el CRM.");
    if (c.status === "fulfilled") setConversations(c.value);
    else setInboxError(c.reason instanceof Error ? c.reason.message : "No se pudo cargar WhatsApp.");
    setLoading(false);
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { opportunities, conversations, loading, error, inboxError, reload };
}
