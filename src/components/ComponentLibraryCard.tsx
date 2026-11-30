import type { DragEvent } from "react";
import type { CatalogItem } from "../lib/catalog";
import { CategoryIcon } from "./CategoryIcon";

type ComponentLibraryCardProps = {
  item: CatalogItem;
  isSelected: boolean;
  onSelect: () => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void;
  onDoubleClick: () => void;
};

export function ComponentLibraryCard({ item, isSelected, onSelect, onDragStart, onDoubleClick }: ComponentLibraryCardProps) {
  return (
    <button
      type="button"
      className={`component-library-card ${isSelected ? "is-selected" : ""}`}
      draggable
      onDragStart={onDragStart}
      onClick={onSelect}
      onDoubleClick={onDoubleClick}
      aria-pressed={isSelected}
      title={`${item.label} · ${item.category}`}
    >
      <span className="component-library-card-icon"><CategoryIcon category={item.category} size={15} /></span>
      <span className="component-library-card-copy">
        <span className="component-library-card-name">{item.label}</span>
        <span className="component-library-card-category">{item.category}</span>
      </span>
    </button>
  );
}
