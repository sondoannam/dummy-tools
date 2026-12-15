import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { type MethodName, type Params, rpc } from "./rpc";

/**
 * Every read goes through here, so a change can refresh what it touched.
 * `keep` shows the last answer while a new one loads, for lists that are filtered as you type.
 */
export function useRpc<M extends MethodName>(
  method: M,
  params: Params<M>,
  enabled = true,
  keep = false,
) {
  return useQuery({
    queryKey: [method, params],
    queryFn: () => rpc(method, params),
    enabled,
    placeholderData: keep ? keepPreviousData : undefined,
  });
}

/** `value`, once it has stopped changing for `ms`. */
export function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/** A call that changes things; afterwards the listed reads load again. */
export function useRpcAction<M extends MethodName>(method: M, refresh: MethodName[] = []) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (params: Params<M>) => rpc(method, params),
    onSuccess: () => Promise.all(refresh.map((m) => client.invalidateQueries({ queryKey: [m] }))),
  });
}

export function useProfiles() {
  const list = useRpc("claude.profiles.list", {});
  const extra = useRpc("claude.profiles.extra", {});
  const profiles = (list.data?.profiles ?? []).map((p) => {
    const e = extra.data?.profiles.find((x) => x.name === p.name);
    return { ...p, label: e?.label, account: e?.account };
  });
  return { profiles, isLoading: list.isLoading, error: list.error };
}
