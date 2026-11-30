import { Plus, X } from "lucide-react";
import type { CatalogItem } from "../lib/catalog";
import type { ComponentKnowledge } from "../lib/componentKnowledge";
import { CategoryIcon } from "./CategoryIcon";

type ComponentInfoPopupProps = {
  item: CatalogItem;
  knowledge: ComponentKnowledge;
  onClose: () => void;
  onAdd: () => void;
};

export function ComponentInfoPopup({ item, knowledge, onClose, onAdd }: ComponentInfoPopupProps) {
  return (
    <div className="component-info-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="component-info-popup" role="dialog" aria-modal="true" aria-labelledby="component-info-title">
        <header className="component-info-popup-heading">
          <div className="component-info-popup-title">
            <span className="component-info-popup-icon"><CategoryIcon category={item.category} size={18} /></span>
            <div className="component-info-popup-title-copy">
              <span>{item.category}</span>
              <h2 id="component-info-title">{item.label}</h2>
            </div>
          </div>
          <button type="button" className="component-info-popup-close" onClick={onClose} aria-label="Close component details"><X size={15} /></button>
        </header>
        <div className="component-info-popup-body">
          <p className="component-info-summary">{knowledge.summary}</p>
          <p>{knowledge.whenToUse}</p>
        </div>
        <footer className="component-info-popup-footer">
          <button type="button" onClick={onClose}>Close</button>
          <button type="button" className="component-info-add" onClick={onAdd}><Plus size={14} /> Add to canvas</button>
        </footer>
      </section>
    </div>
  );
}
