import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import "./OAuthConsentPage.css";

type AuthorizationDetails = NonNullable<
  Awaited<ReturnType<typeof supabase.auth.oauth.getAuthorizationDetails>>["data"]
>;

export function OAuthConsentPage() {
  const authorizationId = new URLSearchParams(window.location.search).get("authorization_id");
  const [details, setDetails] = useState<AuthorizationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!authorizationId || authorizationId.length > 512) {
        setError("This authorization request is missing or invalid.");
        setLoading(false);
        return;
      }
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        setError("Sign in to ANCHON to review this connection request.");
        setLoading(false);
        return;
      }
      const { data, error: detailsError } =
        await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (!active) return;
      if (detailsError || !data) {
        setError(detailsError?.message || "Could not load the authorization request.");
      } else if (!("authorization_id" in data)) {
        window.location.replace(data.redirect_url);
        return;
      } else {
        setDetails(data);
      }
      setLoading(false);
    }
    void load().catch((cause: unknown) => {
      if (!active) return;
      setError(cause instanceof Error ? cause.message : "Could not load the authorization request.");
      setLoading(false);
    });
    return () => { active = false; };
  }, [authorizationId]);

  async function decide(decision: "approve" | "deny") {
    if (!authorizationId || busy) return;
    setBusy(decision);
    setError("");
    try {
      const result = decision === "approve"
        ? await supabase.auth.oauth.approveAuthorization(authorizationId)
        : await supabase.auth.oauth.denyAuthorization(authorizationId);
      if (result.error || !result.data?.redirect_url) {
        throw result.error ?? new Error("Supabase did not return a redirect URL.");
      }
      window.location.assign(result.data.redirect_url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not process your decision.");
      setBusy(null);
    }
  }

  if (loading) return <main className="oauth-consent-state">Loading connection request…</main>;

  if (!details || !("authorization_id" in details)) {
    return (
      <main className="oauth-consent-state">
        <section className="oauth-consent-card">
          <p className="oauth-consent-kicker">ANCHON ACCOUNT SECURITY</p>
          <h1>Connection request unavailable</h1>
          <p>{error || "This request may have expired. Return to the app that initiated the connection and try again."}</p>
          <a href="/">Return to ANCHON</a>
        </section>
      </main>
    );
  }

  const scopes = details.scope?.split(/\s+/).filter(Boolean) ?? [];

  return (
    <main className="oauth-consent-state">
      <section className="oauth-consent-card">
        <p className="oauth-consent-kicker">ANCHON ACCOUNT SECURITY</p>
        <h1>Connect an application?</h1>
        <p className="oauth-consent-intro">Review what this application is requesting before granting access to your ANCHON account.</p>
        <div className="oauth-consent-client">
          <span className="oauth-consent-client-mark">A</span>
          <div><strong>{details.client.name || "Unknown application"}</strong><small>External application</small></div>
        </div>
        <div className="oauth-consent-detail">
          <span>REDIRECT ADDRESS</span>
          <p>{details.redirect_uri}</p>
        </div>
        <div className="oauth-consent-detail">
          <span>REQUESTED PERMISSIONS</span>
          {scopes.length ? (
            <ul>{scopes.map((scope) => <li key={scope}>{scope}</li>)}</ul>
          ) : <p>No scopes were supplied by the client.</p>}
        </div>
        <p className="oauth-consent-warning">Only approve applications you trust. Access is granted to the permissions listed above. You can deny this request without connecting.</p>
        {error && <p className="oauth-consent-error" role="alert">{error}</p>}
        <div className="oauth-consent-actions">
          <button className="oauth-consent-deny" disabled={busy !== null} onClick={() => void decide("deny")}>
            {busy === "deny" ? "Denying…" : "Deny"}
          </button>
          <button className="oauth-consent-approve" disabled={busy !== null} onClick={() => void decide("approve")}>
            {busy === "approve" ? "Connecting…" : "Approve access"}
          </button>
        </div>
        <a className="oauth-consent-back" href="/">Cancel and return to ANCHON</a>
      </section>
    </main>
  );
}
