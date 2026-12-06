import { CATALOG } from "../src/lib/catalog.js";
import { validateArchitectureGraph, type ArchitectureComponent, type ArchitectureConnection, type RequirementCoverage } from "../src/lib/architectureValidation.js";
import { evaluateSystemDesign, type EvaluationResult } from "../src/lib/evaluationEngine.js";
import { AI_REQUEST_LIMITS, authorizeAndRateLimit, describeProviderFailure, validateGeneratorPayload } from "./_shared/security.js";

declare const process: { env: Record<string, string | undefined> };
const send = (res: any, status: number, body: unknown) =>
  res.status(status).setHeader("Content-Type", "application/json").json(body);

// One validation correction plus one bounded retry for a timeout while reading a provider response body.
const MAX_CORRECTION_ATTEMPTS = 2;
const DEFAULT_OPENROUTER_MODEL = "openrouter/free";
export const GENERATOR_PROVIDER_TIMEOUT_MS = 120_000; // 2 minutes for the free-model generation path.
const PROVIDER_TOTAL_BUDGET_MS = GENERATOR_PROVIDER_TIMEOUT_MS;
// Leave time for authentication and response serialization inside the Vercel window.
const FIRST_ATTEMPT_BUDGET_MS = 90_000;
const CORRECTION_ATTEMPT_BUDGET_MS = 15_000;
function resolveProviderModel(): string {
  const configured = process.env.OPENROUTER_MODEL?.trim();
  return configured || DEFAULT_OPENROUTER_MODEL;
}
function logProviderEvent(event: Record<string, string | number | boolean | null>) {
  console.info(JSON.stringify({ service: "anchon-ai-generator", ...event }));
}

async function readProviderErrorDetails(response: Response, key: string): Promise<{ providerErrorCode: string | number | null; providerErrorMessage: string | null }> {
  try {
    const payload = await response.json() as { error?: { code?: unknown; message?: unknown } };
    const providerError = payload?.error;
    const code = typeof providerError?.code === "string" || typeof providerError?.code === "number"
      ? providerError.code
      : null;
    const message = typeof providerError?.message === "string"
      ? providerError.message.replaceAll(key, "[redacted]").replace(/[\\r\\n\\t]+/g, " ").replace(/\\s+/g, " ").trim().slice(0, 240)
      : null;
    return { providerErrorCode: code, providerErrorMessage: message };
  } catch {
    return { providerErrorCode: null, providerErrorMessage: null };
  }
}

class ProviderStreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderStreamError";
  }
}

async function readProviderStream(response: Response): Promise<string> {
  if (!response.body) throw new ProviderStreamError("Provider returned an empty response stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let eventData: string[] = [];
  let content = "";
  let receivedDone = false;

  const processLine = (line: string) => {
    if (line === "") {
      if (eventData.length === 0) return;
      const data = eventData.join("\n");
      eventData = [];
      if (data === "[DONE]") {
        receivedDone = true;
        return;
      }
      let chunk: any;
      try {
        chunk = JSON.parse(data);
      } catch {
        throw new ProviderStreamError("Provider returned a malformed streaming event.");
      }
      if (chunk?.error) {
        throw new ProviderStreamError("Provider reported an error during generation.");
      }
      const choice = chunk?.choices?.[0];
      if (choice?.finish_reason === "error") {
        throw new ProviderStreamError("Provider terminated generation with an error.");
      }
      const delta = choice?.delta?.content;
      if (typeof delta === "string") content += delta;
      else if (Array.isArray(delta)) {
        content += delta.filter((part: any) => part?.type === "text" && typeof part.text === "string").map((part: any) => part.text).join("");
      }
      return;
    }
    if (line.startsWith(":")) return; // OpenRouter keep-alive comment.
    if (line.startsWith("data:")) eventData.push(line.slice(5).replace(/^ /, ""));
  };

  try {
    while (!receivedDone) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        processLine(line);
        if (receivedDone) break;
      }
    }
    buffer += decoder.decode();
    if (buffer) processLine(buffer);
    if (eventData.length) processLine("");
  } finally {
    reader.releaseLock();
  }
  if (!content.trim()) throw new ProviderStreamError("Provider completed without architecture content.");
  return content;
}

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    architectureName: { type: "string" },
    overview: { type: "string" },
    requestFlow: { type: "string" },
    designDecisions: { type: "array", items: { type: "string" } },
    assumptions: { type: "array", items: { type: "string" } },
    requirementCoverage: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          requirement: { type: "string" },
          componentIds: { type: "array", items: { type: "string" } },
          rationale: { type: "string" },
        },
        required: ["requirement", "componentIds", "rationale"],
      },
    },
    components: {
      type: "array", minItems: 3, maxItems: 24,
      items: {
        type: "object", additionalProperties: false,
        properties: {
          id: { type: "string" }, typeKey: { type: "string" },
          label: { type: "string" }, notes: { type: "string" },
        },
        required: ["id", "typeKey", "label", "notes"],
      },
    },
    connections: {
      type: "array", maxItems: 48,
      items: {
        type: "object", additionalProperties: false,
        properties: {
          source: { type: "string" }, target: { type: "string" },
          label: { type: "string" }, communicationType: { type: "string" },
          purpose: { type: "string" },
        },
        required: ["source", "target", "label", "communicationType", "purpose"],
      },
    },
  },
  required: ["architectureName", "overview", "requestFlow", "designDecisions", "assumptions", "requirementCoverage", "components", "connections"],
} as const;

function normalizeArchitecture(parsed: any, name: string) {
  const catalogByType = new Map(CATALOG.map((item) => [item.typeKey, item]));
  const used = new Set<string>();
  const rawComponents = Array.isArray(parsed.components) ? parsed.components.slice(0, 24) : [];
  const components: ArchitectureComponent[] = rawComponents.flatMap((component: any, index: number) => {
    const item = catalogByType.get(component.typeKey);
    if (!item) return [];
    let id = String(component.id || `component-${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 60) || `component-${index + 1}`;
    if (used.has(id)) id = `${id}-${index + 1}`;
    used.add(id);
    return [{
      id,
      typeKey: item.typeKey,
      label: String(component.label || item.label).trim().slice(0, 80),
      category: item.category,
      notes: String(component.notes || "").trim().slice(0, 500),
    }];
  });
  const validIds = new Set(components.map((component) => component.id));
  const connections: ArchitectureConnection[] = (Array.isArray(parsed.connections) ? parsed.connections : [])
    .slice(0, 48)
    .filter((edge: any) => validIds.has(edge.source) && validIds.has(edge.target))
    .map((edge: any) => ({
      source: String(edge.source),
      target: String(edge.target),
      label: String(edge.label || "").trim().slice(0, 100),
      communicationType: String(edge.communicationType || "").trim().slice(0, 100),
      purpose: String(edge.purpose || "").trim().slice(0, 300),
    }));
  const requirementCoverage: RequirementCoverage[] = (Array.isArray(parsed.requirementCoverage) ? parsed.requirementCoverage : [])
    .slice(0, 30)
    .map((entry: any) => ({
      requirement: String(entry.requirement || "").trim().slice(0, 300),
      componentIds: Array.isArray(entry.componentIds) ? entry.componentIds.filter((id: unknown): id is string => typeof id === "string").slice(0, 24) : [],
      rationale: String(entry.rationale || "").trim().slice(0, 500),
    }));
  const validation = validateArchitectureGraph({
    components,
    connections,
    validTypeKeys: new Set(CATALOG.map((item) => item.typeKey)),
    requirementCoverage,
  });
  return {
    architectureName: String(parsed.architectureName || name).trim().slice(0, 120),
    overview: String(parsed.overview || "").trim().slice(0, 1500),
    requestFlow: String(parsed.requestFlow || "").trim().slice(0, 1500),
    designDecisions: Array.isArray(parsed.designDecisions) ? parsed.designDecisions.slice(0, 10).map((value: unknown) => String(value).slice(0, 500)) : [],
    assumptions: Array.isArray(parsed.assumptions) ? parsed.assumptions.slice(0, 10).map((value: unknown) => String(value).slice(0, 500)) : [],
    requirementCoverage,
    components,
    connections,
    validation,
  };
}

export const config = { maxDuration: 150 };

export default async function handler(req: any, res: any) {
  const authorized = await authorizeAndRateLimit(req, res, AI_REQUEST_LIMITS.generatorBodyBytes);
  if (!authorized) return;
  const body = req.body as Record<string, unknown>;
  const validationError = validateGeneratorPayload(body);
  if (validationError) return send(res, 400, { error: validationError });
  // Vercel values are raw secrets; tolerate accidental surrounding whitespace or a pasted Bearer prefix.
  const key = process.env.OPENROUTER_API_KEY?.trim().replace(/^Bearer\\s+/i, "").trim();
  if (!key) return send(res, 503, { error: "Architecture generation is not configured on the server." });

  const { name, requirements, instruction, currentArchitecture } = body as { name: string; requirements: string; instruction?: string; currentArchitecture?: unknown };

  const catalog = CATALOG.map((item) => ({ typeKey: item.typeKey, label: item.label, category: item.category }));
  const editing = typeof instruction === "string" && instruction.trim().length > 0;
  const system = editing
    ? `You are ANCHON's architecture editing agent and incident-resolution architect. Treat the user instruction as a potential report of a real architecture problem: identify its likely cause, preserve unrelated design choices, and make the smallest change that removes the cause. Return the complete resulting architecture graph, not a patch. Apply the user instruction to the supplied current architecture. Preserve every component and connection not explicitly changed; create, update, or delete only what the instruction requests. Keep IDs stable for unchanged components. Requirements are context, not permission to replace unrelated parts. If ambiguous, make the smallest conservative change and state assumptions.\n\n`
    : `You are ANCHON's senior system architect and incident-resolution architect. Design the smallest practical architecture that satisfies the stated requirements and directly addresses any failure/problem described by the user. Do not generate a component inventory: design a coherent directed workflow first, then add only justified supporting infrastructure.\n\n`;
  const rules = `ARCHITECTURE RULES:
- Use only catalog typeKey values from this catalog: ${JSON.stringify(catalog)}
- Every component's notes must state its specific responsibility and why it is needed. Avoid overlapping services unless the distinct responsibilities and trade-off are explicit.
- Every connection must have source, target, a concise label, communicationType (for example synchronous HTTPS/API, tool invocation, async event, database read/write), and purpose. Connect only components that actually interact.
- Build the primary business request path end-to-end before adding secondary infrastructure.
- Never connect an untrusted client directly to a private database or privileged data store. Route data access through a trusted backend/API boundary with server-side authentication and authorization; browser-to-database access is acceptable only when explicitly designed around a safe public client, strict row-level security, and least-privilege policies.
- Model authorization and approval gates for sensitive actions explicitly when requirements need them. Do not rely on the LLM alone to enforce security or transaction safety.
- State assumptions rather than inventing traffic volumes, availability targets, vendors, or operational requirements.
- requirementCoverage must map each key requirement to real component IDs and explain how they satisfy it. Do not reference nonexistent IDs.
- Prefer simple deployment and fewer components unless requirements justify distribution, caching, queues, gateways, or separate model services.
- Keep component count between 3 and 24 and connections at most 48.
- Return valid structured output only. Catalog: ${JSON.stringify(catalog)}`;

  let correctionFeedback = "";
  let last: ReturnType<typeof normalizeArchitecture> | null = null;
  let lastEvaluation: EvaluationResult | null = null;
  const model = resolveProviderModel();
  const providerDeadline = Date.now() + PROVIDER_TOTAL_BUDGET_MS;
  try {
    for (let attempt = 0; attempt <= MAX_CORRECTION_ATTEMPTS; attempt += 1) {
      const remainingBudgetMs = providerDeadline - Date.now();
      if (remainingBudgetMs <= 0) {
        logProviderEvent({ event: "deadline_exhausted", model, attempt, elapsedMs: PROVIDER_TOTAL_BUDGET_MS, timedOut: true });
        break;
      }
      const attemptBudgetMs = Math.min(attempt === 0 ? FIRST_ATTEMPT_BUDGET_MS : CORRECTION_ATTEMPT_BUDGET_MS, remainingBudgetMs);
      const attemptStartedAt = Date.now();
      let response: Response;
      try {
        response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.APP_URL ?? "https://breachx-ashy.vercel.app",
          "X-Title": "ANCHON Architecture Generator",
        },
        body: JSON.stringify({
          model,
          temperature: attempt === 0 ? 0.15 : 0.05,
          messages: [
            { role: "system", content: system + rules },
            {
              role: "user",
              content: JSON.stringify({
                name: name.trim(),
                requirements: requirements.trim(),
                instruction: editing ? instruction.trim() : "",
                currentArchitecture: currentArchitecture ?? null,
                correctionFeedback,
              }),
            },
          ],
          provider: { require_parameters: true },
          stream: true,
          response_format: { type: "json_schema", json_schema: { name: "architecture", strict: true, schema } },
        }),
        signal: AbortSignal.timeout(attemptBudgetMs),
        });
      } catch (error) {
        const elapsedMs = Date.now() - attemptStartedAt;
        const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        const remainingBudgetMs = Math.max(0, providerDeadline - Date.now());
        logProviderEvent({ event: "request_error", model, attempt, elapsedMs, timedOut, errorType: error instanceof Error ? error.name : "UnknownError", remainingBudgetMs });
        // Free-model routing can be transiently slow; retry one timeout within the hard deadline.
        if (timedOut && attempt < MAX_CORRECTION_ATTEMPTS && remainingBudgetMs > 1_000) {
          correctionFeedback = "The previous provider request timed out. Return the complete architecture JSON promptly; do not omit required graph fields.";
          continue;
        }
        throw error;
      }
      const latencyMs = Date.now() - attemptStartedAt;
      const requestId = response.headers?.get?.("x-request-id") ?? response.headers?.get?.("x-openrouter-request-id") ?? null;
      logProviderEvent({ event: "response", model, attempt, status: response.status, latencyMs, timedOut: false, requestId });
      if (!response.ok) {
        const providerError = await readProviderErrorDetails(response, key);
        logProviderEvent({ event: "provider_rejected_request", model, attempt, status: response.status, ...providerError });
        const message = response.status === 401
          ? "OpenRouter rejected the configured API key. Check the raw OPENROUTER_API_KEY value in Vercel Production and deploy a new build."
          : response.status === 402
            ? "OpenRouter reports that this account has insufficient credits for the selected route."
            : response.status === 403
              ? "OpenRouter denied access to the selected model or provider route."
              : response.status === 429
                ? "OpenRouter rate-limited this request. Try again shortly."
                : "The architecture provider failed. Try again shortly.";
        return send(res, 502, { error: message });
      }

      // HTTP 200 only confirms headers. Consume the SSE stream and inspect
      // in-band provider errors before treating the generation as successful.
      let raw: string;
      try {
        raw = await readProviderStream(response);
        logProviderEvent({ event: "response_stream_completed", model, attempt, elapsedMs: Date.now() - attemptStartedAt, timedOut: false });
      } catch (error) {
        const elapsedMs = Date.now() - attemptStartedAt;
        const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        const remainingBudgetMs = Math.max(0, providerDeadline - Date.now());
        logProviderEvent({
          event: "response_stream_error",
          model,
          attempt,
          elapsedMs,
          timedOut,
          errorType: error instanceof Error ? error.name : "UnknownError",
          remainingBudgetMs,
        });
        if ((timedOut || error instanceof ProviderStreamError) && attempt < MAX_CORRECTION_ATTEMPTS && remainingBudgetMs > 1_000) {
          correctionFeedback = [
            correctionFeedback,
            "The previous provider stream failed before returning a complete architecture. Retry with a complete, concise JSON architecture response.",
          ].filter(Boolean).join("\n");
          continue;
        }
        throw error;
      }
      const normalized = normalizeArchitecture(JSON.parse(raw), name);
      last = normalized;
      lastEvaluation = evaluateSystemDesign({
        application: { name: normalized.architectureName, description: requirements.trim() + "\n\nUser-reported issue or requested change: " + (editing ? instruction.trim() : "No separate issue supplied.") },
        nodes: normalized.components.map((component) => ({ id: component.id, type: "blueprintNode", data: { label: component.label, typeKey: component.typeKey, category: component.category, notes: component.notes } })),
        edges: normalized.connections.map((edge, index) => ({ id: "generated-edge-" + index, source: edge.source, target: edge.target })),
        notes: requirements.trim() + "\n" + (editing ? instruction.trim() : ""),
      });
      const blockingFindings = lastEvaluation.findings.filter((finding) => finding.severity === "critical" || finding.severity === "high");
      if (normalized.validation.passed && blockingFindings.length === 0) {
        return send(res, 200, { ...normalized, evaluation: { passed: true, score: lastEvaluation.score, findings: lastEvaluation.findings, summary: lastEvaluation.summary } });
      }
      correctionFeedback = [
        "The previous architecture did not pass the architecture judge. Correct the graph before returning it. Do not dismiss a finding by changing its wording; fix the underlying graph while preserving the user intended behavior.",
        ...normalized.validation.errors.map((message) => `STRUCTURAL ERROR: ${message}`),
        ...normalized.validation.warnings.map((message) => `STRUCTURAL WARNING: ${message}`),
        ...blockingFindings.map((finding) => `JUDGE ${finding.severity.toUpperCase()}: ${finding.title}. ${finding.description} Recommended fix: ${finding.recommendation}`),
        "Return a complete corrected graph. Keep requirement coverage IDs synchronized with component IDs. Do not introduce a direct client-to-private-database path.",
      ].join("\n");
    }
    if (last) {
      return send(res, 502, {
        error: "The generated architecture did not pass validation after a correction attempt. No graph was returned as validated.",
        validation: last.validation,
        evaluation: lastEvaluation ? { passed: false, score: lastEvaluation.score, findings: lastEvaluation.findings, summary: lastEvaluation.summary } : null,
      });
    }
    return send(res, 502, { error: "Could not generate a valid architecture. Please try again." });
  } catch (error) {
    const failure = describeProviderFailure(error);
    logProviderEvent({ event: "generation_failed", model, status: failure.status, timedOut: failure.status === 504, errorType: error instanceof Error ? error.name : "UnknownError" });
    return send(res, failure.status, { error: failure.message });
  }
}
