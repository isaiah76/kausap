import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Callbacks for useMutation that apply `update` to every cached query matching
 * `queryKey` right away, restore the previous data if the request fails, and
 * refetch when it settles so the cache ends up matching the server.
 */
export function optimisticUpdate<TData, TVars>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  update: (old: TData | undefined, vars: TVars) => TData | undefined,
) {
  return {
    onMutate: async (vars: TVars) => {
      await queryClient.cancelQueries({ queryKey });
      const snapshot = queryClient.getQueriesData<TData>({ queryKey });
      queryClient.setQueriesData<TData>({ queryKey }, (old) => update(old, vars));
      return { snapshot };
    },
    onError: (_error: unknown, _vars: TVars, context?: { snapshot: [QueryKey, TData | undefined][] }) => {
      context?.snapshot.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  };
}
