import type { MouseEventHandler, ReactNode } from "react";
import { X } from "lucide-react";
import { AnchonLogo } from "./AnchonLogo";

type AgentSidebarProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  onMouseLeave?: MouseEventHandler<HTMLElement>;
};

export function AgentSidebar({ open, onClose, children, onMouseLeave }: AgentSidebarProps) {
  return (
    <aside id="floating-ai-chat-panel" className={`agent-sidebar anchon-app-sidebar ${open ? "is-open" : "is-closed"}`} aria-label="ANCHON architecture assistant" aria-hidden={!open} inert={!open} onMouseLeave={onMouseLeave}>
      <header className="agent-sidebar-heading">
        <div className="dashboard-brand agent-sidebar-brand">
          <span className="dashboard-brand-mark"><AnchonLogo size={23} /></span>
          <span><strong>ANCHON AI</strong><small>DESIGN AGENT</small></span>
        </div>
        <button type="button" className="agent-sidebar-close" onClick={onClose} aria-label="Close assistant"><X size={15} /></button>
      </header>
      <div className="agent-sidebar-content">{children}</div>
    </aside>
  );
}
