import type { MouseEventHandler } from "react";
import { Layers3, Settings } from "lucide-react";
import { AnchonLogo } from "./AnchonLogo";
import { EdgeRevealSidebar } from "./EdgeRevealSidebar";
import "./AppSidebar.css";

export type AppNavigationItem = "designer" | "settings";

type AppSidebarProps = {
  activeItem: AppNavigationItem;
  onNavigate: (item: AppNavigationItem) => void;
  isOpen?: boolean;
  projectCount?: number;
  onMouseLeave?: MouseEventHandler<HTMLElement>;
};

export function AppSidebar({ activeItem, onNavigate, isOpen = false, projectCount, onMouseLeave }: AppSidebarProps) {
  return (
    <EdgeRevealSidebar
      className="dashboard-sidebar anchon-app-sidebar"
      isOpen={isOpen}
      label="Main navigation"
      onMouseLeave={onMouseLeave ?? (() => undefined)}
    >
      <button type="button" className="dashboard-brand" onClick={() => onNavigate("designer")} aria-label="ANCHON Designer">
        <span className="dashboard-brand-mark"><AnchonLogo size={24} /></span>
        <span><strong>ANCHON</strong><small>ARCHITECTURE STUDIO</small></span>
      </button>
      <div className="dashboard-nav-label">WORKSPACE</div>
      <nav className="dashboard-nav" aria-label="Workspace navigation">
        <button type="button" className={activeItem === "designer" ? "is-active" : ""} aria-current={activeItem === "designer" ? "page" : undefined} onClick={() => onNavigate("designer")}>
          <Layers3 size={17} /><span>Designer</span>
          {projectCount !== undefined && <span className="dashboard-nav-count">{projectCount}</span>}
        </button>
      </nav>
      <div className="dashboard-sidebar-spacer" />
      <nav className="dashboard-nav dashboard-nav-bottom" aria-label="Account navigation">
        <button type="button" className={activeItem === "settings" ? "is-active" : ""} aria-current={activeItem === "settings" ? "page" : undefined} onClick={() => onNavigate("settings")}>
          <Settings size={17} /><span>Settings</span>
        </button>
      </nav>
      <div className="dashboard-sidebar-footer"><span className="dashboard-status-dot" /> Private workspace</div>
    </EdgeRevealSidebar>
  );
}
