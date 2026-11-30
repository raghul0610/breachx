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
  if (!open) return null;

  return (
    <aside id="floating-ai-chat-panel" className="agent-sidebar anchon-app-sidebar" aria-label="ANCHON architecture assistant" onMouseLeave={onMouseLeave}>
      <header className="agent-sidebar-heading">
        <div className="agent-sidebar-brand">
          <span className="agent-sidebar-brand-mark"><AnchonLogo size={23} /></span>
          <span className="agent-sidebar-brand-copy">
            <strong>WANT A HAND?</strong>
            <span>ANCHON DESIGN AGENT</span>
          </span>
        </div>
        <button type="button" className="agent-sidebar-close" onClick={onClose} aria-label="Close assistant"><X size={15} /></button>
      </header>
      <div className="agent-sidebar-content">{children}</div>
    </aside>
  );
}
