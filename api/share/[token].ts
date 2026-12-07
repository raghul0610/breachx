import { createClient } from "@supabase/supabase-js";

declare const process: { env: Record<string, string | undefined> };

type Request = { method?: string; query?: Record<string, string | string[] | undefined> };
type Response = { status(code: number): Response; setHeader(name: string, value: string): Response; json(body: unknown): unknown };

export default async function handler(req: Request, res: Response) {
  res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const rawToken = req.query?.token;
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(404).json({ error: "Architecture not found." });
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
    ?? process.env.SUPABASE_ANON_KEY
    ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY
    ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(503).json({ error: "Share service is unavailable." });

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc("resolve_public_project_share", { share_token: token });
  if (error) {
    console.error("public_share_resolve_failed", { code: error.code });
    return res.status(503).json({ error: "Share service is unavailable." });
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return res.status(404).json({ error: "This architecture link is invalid or has been revoked." });

  return res.status(200).json({
    architecture: {
      id: row.id,
      title: row.application_name,
      description: row.application_description,
      nodes: row.nodes,
      edges: row.edges,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  });
}
