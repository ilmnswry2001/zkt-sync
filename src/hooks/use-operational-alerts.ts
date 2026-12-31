import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/use-auth";
import { getOperationalAlerts } from "@/lib/operational-alerts.functions";

export function useOperationalAlerts(take: number) {
  const { user, isAdmin, isHR, isCompanyManager, isDepartmentManager } = useAuth();
  const fetchAlerts = useServerFn(getOperationalAlerts);

  const departmentScoped = isDepartmentManager && !isAdmin && !isHR && !isCompanyManager;
  return useQuery({
    queryKey: [
      "operational-alerts",
      user?.id,
      departmentScoped,
      isAdmin || isHR || isCompanyManager,
      take,
    ],
    queryFn: () => fetchAlerts({ data: { take } }),
    placeholderData: (previous, query) =>
      query?.queryKey[1] === user?.id &&
      query?.queryKey[2] === departmentScoped &&
      query?.queryKey[3] === (isAdmin || isHR || isCompanyManager)
        ? previous
        : undefined,
    staleTime: 60_000,
    enabled: !!user,
    refetchInterval: 120_000,
  });
}
