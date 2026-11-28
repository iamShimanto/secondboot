/** Server-side fetch helper for Server Components.
 * Calls the Express backend directly (no Next rewrite needed server-side).
 * Returns null on any failure — pages render a real error/empty state.
 * Retries once after a short pause on transient failures (429/5xx or a
 * dropped connection, e.g. while the backend restarts): without the retry,
 * a single failed revalidation rendered whole home-page sections as
 * "catalogue service is unavailable" and cached that error for 60s. */
export async function getJson<T>(path: string): Promise<T | null> {
  const base =
    process.env.API_URL ?? "http://localhost:4000";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${base}/api/v1${path}`, {
        headers: { Accept: "application/json" },
        next: { revalidate: 60 },
      });
      if (res.ok) return (await res.json()) as T;
      // A 404 means the resource genuinely does not exist — retrying
      // cannot help. 429/5xx are transient: retry once below.
      if (res.status === 404) return null;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
    }
  }
  return null;
}
