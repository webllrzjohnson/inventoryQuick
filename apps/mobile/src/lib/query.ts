import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Reads are served from local SQLite; they are cheap and must never
      // be considered fresh for long since sync updates them out-of-band.
      staleTime: 0,
      gcTime: 5 * 60_000,
      retry: 1,
    },
  },
});
