import { useQuery } from "@tanstack/react-query";
import { listRequest } from "./list-request";

export type List = {
  id: string;
  name: string;
  member_count: number;
  owner_id?: string;
  image_url?: string | null;
  avatarUrl?: string;
  avatar_url?: string;
};

export function useSearchLists() {
  const query = useQuery({
    queryKey: ["mosaico", "lists"],
    queryFn: async () => {
      const data = await listRequest({ data: { action: "lists" } });
      if (!Array.isArray(data)) throw new Error("Invalid lists");
      return data as List[];
    },
    staleTime: 60_000,
    gcTime: 300_000,
    retry: 2,
    retryDelay: (attempt) =>
      Math.min(1000 * 2 ** attempt, 8000) * (0.5 + Math.random() * 0.5),
  });
  return {
    lists: query.data ?? [],
    status: query.isError ? "error" : query.isPending ? "loading" : "ready",
    retry: () => void query.refetch(),
  };
}
