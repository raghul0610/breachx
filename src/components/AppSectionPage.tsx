import { Layers3, Settings } from "lucide-react";
import { WorkspaceSettings } from "./WorkspacePanels";

export function AppSectionPage({ onNavigate }: { section: "settings"; onNavigate: (section: "projects") => void }) {
  return (
    <div className="app-shell project-dashboard app-section-shell">
      <aside className="dashboard-sidebar" aria-label="Main navigation">
        <button type="button" className="dashboard-brand" onClick={() => onNavigate("projects")} aria-label="ANCHON designer">
          <span className="dashboard-brand-mark"><span>A</span></span>
          <span><strong>ANCHON</strong><small>ARCHITECTURE STUDIO</small></span>
        </button>
        <div className="dashboard-nav-label">WORKSPACE</div>
        <nav className="dashboard-nav">
          <button type="button" onClick={() => onNavigate("projects")}><Layers3 size={17} /><span>Designer</span></button>
        </nav>
        <div className="dashboard-sidebar-spacer" />
        <nav className="dashboard-nav dashboard-nav-bottom" aria-label="Account navigation">
          <button type="button" className="is-active" aria-current="page"><Settings size={17} /><span>Settings</span></button>
        </nav>
        <div className="dashboard-sidebar-footer"><span className="dashboard-status-dot" /> Private workspace</div>
      </aside>
      <div className="dashboard-main app-section-main">
        <header className="topbar">
          <div><strong>ANCHON</strong><span className="topbar-sub"> // SETTINGS</span></div>
          <span className="status-pill">ACCOUNT & SECURITY</span>
        </header>
        <main className="project-dashboard-content app-section-content">
          <WorkspaceSettings />
        </main>
      </div>
    </div>
  );
}
