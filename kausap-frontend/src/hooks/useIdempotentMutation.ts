import { useRef } from "react";
import { useMutation, type UseMutationOptions } from "@tanstack/react-query";
import { ApiError } from "../lib/api";

// Files and FormData do not survive JSON.stringify, so describe them by what identifies them.
function fingerprint(vars: unknown): string {
  return JSON.stringify(vars ?? null, (_k, v) => {
    if (typeof File !== "undefined" && v instanceof File) return ["file", v.name, v.size, v.lastModified];
    if (typeof FormData !== "undefined" && v instanceof FormData) {
      return Array.from(v.entries()).map(([k, val]) =>
        val instanceof File ? [k, val.name, val.size, val.lastModified] : [k, val],
      );
    }
    return v;
  });
}

type Options<TData, TVars, TContext> = Omit<
  UseMutationOptions<TData, Error, TVars, TContext>,
  "mutationFn" | "retry"
> & { mutationFn: (vars: TVars, idempotencyKey: string) => Promise<TData> };

/**
 * useMutation for actions that create something. One Idempotency-Key is kept
 * per logical action: while it is running, repeated calls with the same input
 * (a double click) are ignored; after a failure a retry reuses the key, so a
 * request the server did process is never repeated; after success the next
 * call gets a new key. Network errors are retried twice, which is safe
 * because of the key.
 */
export function useIdempotentMutation<TData = unknown, TVars = void, TContext = unknown>(
  options: Options<TData, TVars, TContext>,
) {
  const { mutationFn, onSuccess, onSettled, ...rest } = options;
  // One key per logical action (by input), kept until that action succeeds.
  const keys = useRef(new Map<string, string>());
  const inflight = useRef<{ fp: string; promise: Promise<TData> } | null>(null);

  const mutation = useMutation<TData, Error, TVars, TContext>({
    ...rest,
    retry: (failures, error) => failures < 2 && !(error instanceof ApiError),
    mutationFn: (vars) => {
      const fp = fingerprint(vars);
      if (!keys.current.has(fp)) keys.current.set(fp, crypto.randomUUID());
      return mutationFn(vars, keys.current.get(fp)!);
    },
    onSuccess: (...args) => {
      keys.current.delete(fingerprint(args[1]));
      return onSuccess?.(...args);
    },
    onSettled: (...args) => {
      inflight.current = null;
      return onSettled?.(...args);
    },
  });

  const mutateAsync = (vars: TVars, opts?: Parameters<typeof mutation.mutateAsync>[1]) => {
    const fp = fingerprint(vars);
    if (inflight.current?.fp === fp) return inflight.current.promise;
    const promise = mutation.mutateAsync(vars, opts);
    inflight.current = { fp, promise };
    return promise;
  };

  const mutate = (vars: TVars, opts?: Parameters<typeof mutation.mutate>[1]) => {
    if (inflight.current?.fp === fingerprint(vars)) return;
    const promise = mutation.mutateAsync(vars, opts);
    inflight.current = { fp: fingerprint(vars), promise };
    promise.catch(() => {}); // errors reach onError / mutation.error
  };

  return { ...mutation, mutate, mutateAsync };
}
