import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// The user ID partitions the cache only. The server resolves the subject from auth.uid().
export function useErpOwner(adminId: string | undefined) {
  const query = useQuery({
    queryKey: ["erp-owner", adminId],
    enabled: !!adminId,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_erp_owner" as never);
      if (error) throw error;
      return data === true;
    },
  });
  return {
    isOwner: !!adminId && query.isSuccess && query.data === true,
    ownerCheckFailed: !!adminId && query.isError,
    retryOwnerCheck: query.refetch,
  };
}
