import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { CATALOG } from "../src/lib/catalog.js";
import { validateEvaluationPayload, isPlainRecord } from "./_shared/security.js";

declare const process: { env: Record<string, string | undefined> };

type Request = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
};
type Response = {
  status(code: number): Response;
  setHeader(name: string, value: string): Response;
  json(body: unknown): unknown;
};

function header(req: Request, name: string): string {
  const value = req.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function send(res: Response, status: number, body: unknown) {
  return res.status(status).setHeader("Cache-Control", "no-store").json(body);
}

function safeText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}

export default async function handler(req: Request, res: Response) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { error: "Method not allowed." });
  }

  const contentType = header(req, "content-type").toLowerCase();
  if (!contentType.includes("application/json") && !contentType.includes("+json")) {
    return send(res, 415, { error: "Content-Type must be application/json." });
  }

  const authorization = header(req, "authorization");
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) return send(res, 401, { error: "A valid ANCHON sign-in is required." });

  if (!isPlainRecord(req.body)) return send(res, 400, { error: "A JSON object is required." });
  const body = req.body;
  const validationError = validateEvaluationPayload(body);
  if (validationError) return send(res, 400, { error: validationError });

  if (!safeText(body.title, 120) || !body.title.trim()) {
    return send(res, 400, { error: "Architecture title must be between 1 and 120 characters." });
  }
  if (!Array.isArray(body.nodes) || !Array.isArray(body.edges)) {
    return send(res, 400, { error: "Nodes and edges must be arrays." });
  if (body.nodes.length < 3 || body.nodes.length > 24 || body.edges.length > 48) {
    return send(res, 400, { error: "Architectures require 3–24 nodes and no more than 48 connections." });
  }

  const catalogKeys = new Set(CATALOG.map((item) => item.typeKey));
  for (const node of body.nodes) {
    if (!isPlainRecord(node) || typeof node.typeKey !== "string" || !catalogKeys.has(node.typeKey)) {
      return send(res, 400, { error: "Every node must use a supported ANCHON catalog typeKey." });
    }
  }

  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY
    ?? process.env.SUPABASE_ANON_KEY
    ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY
    ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return send(res, 503, { error: "Project storage is not configured." });

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
  });

  const { data: userData, error: authError } = await supabase.auth.getUser(match[1]);
  if (authError || !userData.user) return send(res, 401, { error: "Your ANCHON session is invalid or expired." });
  const application = body.application as Record<string, unknown>;
  const projectId = randomUUID();
  const application = body.application as Record<string, unknown>;\n  const projectId = randomUUID();
  const shareToken = randomBytes(32).toString("hex");
  const now = new Date().toISOString();
  const nodes = body.nodes.map((node: Record<string, unknown>, index: number) => {
    const catalogItem = CATALOG.find((item) => item.typeKey === node.typeKey)!;
    return {
      id: node.id,
      type: "blueprintNode",
      position: { x: 100 + (index % 4) * 260, y: 100 + Math.floor(index / 4) * 180 },
      data: {
        label: node.label,
        typeKey: node.typeKey,
        category: catalogItem.category,
        notes: typeof node.notes === "string" ? node.notes : "",
      },
    };
  });
  const edges = body.edges.map((edge: Record<string, unknown>, index: number) => ({
    id: typeof edge.id === "string" && edge.id ? edge.id : `edge-${index + 1}`,
    source: edge.source,
    target: edge.target,
    animated: true,
    markerEnd: { type: "arrowclosed" },
  }));

  const { error: projectError } = await supabase.from("projects").insert({
    id: projectId,
    owner_id: userData.user.id,
    application_name: body.title.trim(),
    application_description: application.description,
    nodes,
    edges,
    notes: typeof body.notes === "string" ? body.notes : "",
    workload: isPlainRecord(body.workload) ? body.workload : null,
    viewport: null,
    status: "draft",
  });
  if (projectError) {
    console.error("mcp_project_insert_failed", { code: projectError.code });
    return send(res, 500, { error: "ANCHON could not save this architecture." });
  }

  const { error: shareError } = await supabase.from("project_shares").insert({
    token: shareToken,
    project_id: projectId,
    owner_id: userData.user.id,
  });
  if (shareError) {
    await supabase.from("projects").delete().eq("id", projectId);
    console.error("mcp_project_share_insert_failed", { code: shareError.code });
    return send(res, 500, { error: "ANCHON could not create a share link." });
  }

  const appBaseUrl = (process.env.ANCHON_PUBLIC_APP_URL ?? "https://breachx-ashy.vercel.app").replace(/\/+$/, "");
  return send(res, 201, {
    success: true,
    architecture_id: projectId,
    title: body.title.trim(),
    share_url: `${appBaseUrl}/share/${shareToken}`,
    viewer_access: "public_read_only",
  });
}
