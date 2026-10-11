import { useQuery } from "@tanstack/react-query";
import { useStore } from "@/lib/store";
import { loadProjectManagement } from "./repo";
export function useProjectManagement() {
  const { authed, userEmail } = useStore();
  const query = useQuery({
    queryKey: ["project-management", userEmail],
    queryFn: loadProjectManagement,
    enabled: authed,
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return { ...query, sketches: query.data?.sketches ?? [], stock: query.data?.stock ?? [] };
}
