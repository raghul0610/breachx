import { useEffect, useMemo, useState } from "react";
import { ReactFlow, Background, Controls, MiniMap, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { BlueprintNode } from "../components/BlueprintNode";
import "../categoryVisuals.css";
import "../architectureWorkspaceRefresh.css";
import "./PublicSharePage.css";

type SharedArchitecture = {
  id: string;
  title: string;
  description: string;
  nodes: Node[];
  edges: Edge[];
  notes: string;
  createdAt: string;
  updatedAt: string;
};

const nodeTypes = { blueprintNode: BlueprintNode };

export function PublicSharePage({ token }: { token: string }) {
  const [architecture, setArchitecture] = useState<SharedArchitecture | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/share/${encodeURIComponent(token)}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    }).then(async (response) => {
      const payload = await response.json() as { architecture?: SharedArchitecture; error?: string };
      if (!response.ok || !payload.architecture) throw new Error(payload.error || "Could not load this architecture.");
      setArchitecture(payload.architecture);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load this architecture.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token]);

  const nodes = useMemo(() => architecture?.nodes ?? [], [architecture]);
  const edges = useMemo(() => architecture?.edges ?? [], [architecture]);

  if (loading) return <main className="public-share-state">Loading shared architecture…</main>;
  if (error || !architecture) return <main className="public-share-state"><h1>Architecture unavailable</h1><p>{error || "This link may have been revoked."}</p><a href="/">Open ANCHON</a></main>;

  return (
    <main className="public-share-page">
      <header className="public-share-header">
        <a className="public-share-brand" href="/">ANCHON</a>
        <span>SHARED ARCHITECTURE · READ ONLY</span>
        <a className="public-share-cta" href="/">Open Designer</a>
      </header>
      <section className="public-share-title">
        <div><p>ARCHITECTURE BLUEPRINT</p><h1>{architecture.title}</h1><span>{architecture.description}</span></div>
        <small>{nodes.length} components · {edges.length} connections</small>
      </section>
      <section className="public-share-canvas" aria-label="Read-only architecture diagram">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.2, maxZoom: 1.2 }} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} panOnDrag zoomOnScroll>
          <Background />
          <MiniMap pannable zoomable />
          <Controls showInteractive={false} />
        </ReactFlow>
      </section>
      {architecture.notes && <p className="public-share-notes">{architecture.notes}</p>}
      <footer className="public-share-footer">Created with ANCHON · Interactive system architecture design</footer>
    </main>
  );
}
