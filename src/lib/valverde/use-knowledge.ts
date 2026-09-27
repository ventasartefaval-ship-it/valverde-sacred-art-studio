import { useCallback, useEffect, useRef, useState } from "react";
import { loadKnowledge } from "./knowledge-repo";
import type { KnowledgeEntry } from "./knowledge";

export function useKnowledge() {
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const result = await loadKnowledge();
      if (request.current === current) setEntries(result);
    } catch (e) {
      if (request.current === current) {
        setEntries([]);
        setError(e instanceof Error ? e.message : "No se pudo cargar Cerebro Valverde.");
      }
    } finally {
      if (request.current === current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const requests = request;
    void refresh();
    return () => {
      requests.current++;
    };
  }, [refresh]);
  return { entries, loading, error, refresh };
}
