import { useState } from "react";
import { WorkspaceSettings } from "./WorkspacePanels";
import { AppSidebar } from "./AppSidebar";

export function AppSectionPage({ onNavigate }: { section: "settings"; onNavigate: (section: "projects") => void }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-shell project-dashboard app-section-shell" onMouseMove={(event) => { if (event.clientX <= 24) setSidebarOpen(true); }}>
      <AppSidebar
        activeItem="settings"
        isOpen={sidebarOpen}
        onNavigate={(item) => { if (item === "designer") onNavigate("projects"); }}
        onMouseLeave={(event) => { if (event.clientX > 24) setSidebarOpen(false); }}
      />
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
