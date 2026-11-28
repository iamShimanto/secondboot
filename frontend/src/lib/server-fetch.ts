/** Server-side fetch helper for Server Components.
 * Calls the Express backend directly (no Next rewrite needed server-side).
 * Returns null on any failure — pages render a real error/empty state. */
export async function getJson<T>(path: string): Promise<T | null> {
  const base =
    process.env.API_URL ?? "http://localhost:4000";
  try {
    const res = await fetch(`${base}/api/v1${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
