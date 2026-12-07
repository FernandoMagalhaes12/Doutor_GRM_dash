import { useQuery } from "@tanstack/react-query";
import { client, orpc } from "../lib/api";
export const TRIP_REFRESH = 60_000;

export function tripRefreshDelay(error: unknown, live: boolean) {
  if (!error) return live ? TRIP_REFRESH : false;
  if (
    typeof error === "object" &&
    "code" in error &&
    (error.code === "UNAUTHORIZED" ||
      error.code === "BAD_REQUEST" ||
      error.code === "SERVICE_UNAVAILABLE")
  )
    return false;
  const data = typeof error === "object" && "data" in error ? error.data : null;
  if (
    data &&
    typeof data === "object" &&
    "retryInMs" in data &&
    typeof data.retryInMs === "number" &&
    Number.isFinite(data.retryInMs)
  ) {
    return Math.min(2_147_000_000, Math.max(1000, data.retryInMs + 350));
  }
  return TRIP_REFRESH;
}

export function useTripReport(
  input: { from: string; to: string },
  enabled: boolean,
  live: boolean,
) {
  return useQuery(
    orpc.trips.report.queryOptions({
      input,
      enabled,
      retry: false,
      networkMode: "always",
      staleTime: 0,
      gcTime: 300_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchInterval: (query) => enabled && tripRefreshDelay(query.state.error, live),
      refetchIntervalInBackground: false,
      queryFn: ({ signal }) =>
        client.trips.report(input, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
        }),
    }),
  );
}
