import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

// A 4xx will not fix itself, so only network errors and 5xx are retried.
const retryTransient = (failures: number, error: unknown) =>
  failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: retryTransient },
    mutations: { retry: 0 },
  },
});
