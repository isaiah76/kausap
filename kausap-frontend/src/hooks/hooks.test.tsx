import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useDebouncedValue } from "./useDebouncedValue";
import { useIdempotentMutation } from "./useIdempotentMutation";
import { optimisticUpdate } from "../lib/optimistic";
import { ApiError } from "../lib/api";

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

describe("useDebouncedValue", () => {
  it("only follows the value after it stops changing", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 300), { initialProps: { v: "a" } });
    rerender({ v: "ab" });
    rerender({ v: "abc" });
    act(() => void vi.advanceTimersByTime(299));
    expect(result.current).toBe("a");
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toBe("abc");
    vi.useRealTimers();
  });
});

describe("useIdempotentMutation", () => {
  it("ignores a double click and sends one key", async () => {
    const fn = vi.fn(async (_v: string, _key: string) => "ok");
    const { result } = renderHook(() => useIdempotentMutation({ mutationFn: fn }), { wrapper });
    act(() => {
      result.current.mutate("same");
      result.current.mutate("same");
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("reuses the key after a failure, and uses a new one after success", async () => {
    const keys: string[] = [];
    let fail = true;
    const fn = async (_v: string, key: string) => {
      keys.push(key);
      if (fail) throw new ApiError("nope", 500);
      return "ok";
    };
    const { result } = renderHook(() => useIdempotentMutation({ mutationFn: fn }), { wrapper });

    await act(async () => void (await result.current.mutateAsync("x").catch(() => {})));
    fail = false;
    await act(async () => void (await result.current.mutateAsync("x")));
    await act(async () => void (await result.current.mutateAsync("x")));

    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("uses a new key when the input changes", async () => {
    const keys: string[] = [];
    const fn = async (_v: string, key: string) => {
      keys.push(key);
      throw new ApiError("nope", 400);
    };
    const { result } = renderHook(() => useIdempotentMutation({ mutationFn: fn }), { wrapper });
    await act(async () => void (await result.current.mutateAsync("a").catch(() => {})));
    await act(async () => void (await result.current.mutateAsync("b").catch(() => {})));
    expect(keys[1]).not.toBe(keys[0]);
  });
});

describe("optimisticUpdate", () => {
  it("updates the cache at once and rolls back on error", async () => {
    client.setQueryData(["items"], ["a"]);
    const handlers = optimisticUpdate<string[], string>(client, ["items"], (old, v) => [...(old ?? []), v]);

    const context = await handlers.onMutate("b");
    expect(client.getQueryData(["items"])).toEqual(["a", "b"]);

    handlers.onError(new Error("fail"), "b", context);
    expect(client.getQueryData(["items"])).toEqual(["a"]);
  });
});
