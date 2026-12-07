import { z } from "zod";
import { authed } from "../middleware/auth";
import { readTrips, TripReportError } from "../services/trips";

const retryData = z.object({ retryInMs: z.number().nonnegative() });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const trips = {
  report: authed
    .errors({
      BAD_REQUEST: {},
      SERVICE_UNAVAILABLE: {},
      TOO_MANY_REQUESTS: { data: retryData },
      BAD_GATEWAY: { data: retryData },
    })
    .input(z.object({ from: date, to: date }).strict())
    .handler(async ({ input, errors }) => {
      try {
        return await readTrips(input);
      } catch (error) {
        if (error instanceof TripReportError) {
          const { status, message, retryInMs } = error;
          if (status === "TOO_MANY_REQUESTS" || status === "BAD_GATEWAY")
            throw errors[status]({ message, data: { retryInMs } });
          throw errors[status]({ message });
        }
        throw error;
      }
    }),
};
