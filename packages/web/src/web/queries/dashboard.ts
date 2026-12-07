import { useQuery, useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { orpc, client } from "../lib/api";
import type { Filters } from "../../api/services/calculations";
import type { AnalysisFilters } from "../../api/services/analysis";

type Validation = Awaited<ReturnType<typeof client.dashboard.validateSelection>>;
type Connection = {
  phase: "validating" | "loading" | "waiting" | "connected";
  nextAt: number;
  error?: string;
  progress?: Validation;
};
const initial: Connection = { phase: "validating", nextAt: 0 };
const INTERVAL = 60_000;
const reportOptions = {
  staleTime: 15_000,
  gcTime: 60_000,
  retry: false,
  networkMode: "always", // A lost connection must fail, not leave the reload paused.
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

// One loop per full filter selection. Validation has its own endpoint and can
// never replace the report query function or start a second scheduled loop.
function useSelectionConnection<
  T extends { sync: { hasData: boolean; lastSuccess: number | null } },
>(
  { from, to }: { from: string; to: string },
  queryKey: QueryKey,
  query: { refetch: () => Promise<{ data?: T; error: unknown }> },
) {
  const qc = useQueryClient();
  const key = JSON.stringify(queryKey);
  const selection = useMemo(() => ({ key }), [key]);
  const [view, setView] = useState<{ selection: typeof selection; state: Connection }>();
  const refresh = useRef<() => void>(() => {});
  const source = useRef({ queryKey, refetch: query.refetch });
  source.current = { queryKey, refetch: query.refetch };
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let allowedAt = 0;
    const life = new AbortController();
    const report = source.current;
    const show = (state: Connection) => {
      if (!life.signal.aborted) setView({ selection, state });
    };
    function arm() {
      clearTimeout(timer);
      timer = setTimeout(run, Math.min(2_147_483_647, Math.max(0, allowedAt - Date.now())));
    }
    function schedule(state: Connection) {
      if (life.signal.aborted) return;
      allowedAt = state.nextAt;
      show(state);
      arm();
    }
    async function run() {
      if (life.signal.aborted || busy) return;
      if (Date.now() < allowedAt) {
        arm();
        return;
      }
      clearTimeout(timer);
      busy = true;
      show(initial);
      let nextAt = 0;
      try {
        const result = await client.dashboard.validateSelection(
          { from, to },
          {
            signal: AbortSignal.any([life.signal, AbortSignal.timeout(75_000)]),
          },
        );
        if (life.signal.aborted) return;
        const verifiedAt = Date.now();
        nextAt = verifiedAt + Math.max(750, result.retryInMs);
        if (!result.validated || result.lastSuccess === null) {
          schedule({
            phase: "waiting",
            nextAt,
            progress: result,
            error: result.error ?? undefined,
          });
          return;
        }
        show({ phase: "loading", nextAt });
        // An initial snapshot read might have begun before the GRM commit.
        await qc.cancelQueries({ queryKey: report.queryKey, exact: true });
        if (life.signal.aborted) return;
        const loaded = await report.refetch();
        if (life.signal.aborted) return;
        if (
          loaded.error ||
          !loaded.data?.sync.hasData ||
          (loaded.data.sync.lastSuccess ?? 0) < result.lastSuccess
        )
          throw new Error("snapshot not loaded");
        schedule({ phase: "connected", nextAt: Math.max(nextAt, verifiedAt + INTERVAL) });
      } catch {
        schedule({
          phase: "waiting",
          nextAt: Math.max(nextAt, Date.now() + 5_000),
          error: nextAt
            ? "O GRM respondeu, mas não foi possível carregar a base validada."
            : "Não foi possível confirmar a consulta ao GRM. Uma nova tentativa será feita automaticamente.",
        });
      } finally {
        busy = false;
      }
    }
    refresh.current = run;
    // Coalesce intermediate date edits before sending the selection.
    timer = setTimeout(run, 250);
    return () => {
      life.abort();
      clearTimeout(timer);
      refresh.current = () => {};
    };
  }, [selection, from, to, qc]);
  return {
    connection: view?.selection === selection ? view.state : initial,
    refreshSelection: () => refresh.current(),
  };
}

export function useDashboard(input: Filters) {
  const reportInput = { ...input, snapshotOnly: true };
  const options = orpc.dashboard.read.queryOptions({
    input: reportInput,
    ...reportOptions,
    queryFn: ({ signal }) =>
      client.dashboard.read(reportInput, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
      }),
  });
  const query = useQuery(options);
  return { ...query, ...useSelectionConnection(input, options.queryKey, query) };
}
export function useAnalysis(input: AnalysisFilters) {
  const reportInput = { ...input, snapshotOnly: true };
  const options = orpc.dashboard.analysis.queryOptions({
    input: reportInput,
    ...reportOptions,
    queryFn: ({ signal }) =>
      client.dashboard.analysis(reportInput, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
      }),
  });
  const query = useQuery(options);
  return { ...query, ...useSelectionConnection(input, options.queryKey, query) };
}
export function useShiftSettings() {
  return useQuery(orpc.dashboard.shiftSettings.queryOptions({ staleTime: 60000, retry: false }));
}
export function useSaveShiftSettings() {
  const qc = useQueryClient();
  return useMutation(
    orpc.dashboard.saveShiftSettings.mutationOptions({
      onSuccess: async (data) => {
        qc.setQueryData(orpc.dashboard.shiftSettings.queryOptions().queryKey, data);
        await qc.invalidateQueries({ queryKey: orpc.dashboard.analysis.key() });
      },
    }),
  );
}
