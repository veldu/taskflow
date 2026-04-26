import React from 'react';
import { DropdownSelect, type DropdownSelectItem } from './DropdownSelect';

export interface FacetDropdownItem {
  id: string;
  label: string;
  color?: string;
  description?: string;
}

type FacetDropdownCommonProps = {
  className?: string;
  emptyLabel: string;
  items: FacetDropdownItem[];
  label: string;
};

type FacetDropdownSingleProps = FacetDropdownCommonProps & {
  selectionMode?: 'single';
  selectedId: string | null;
  onSelect: (value: string | null) => void;
};

type FacetDropdownMultipleProps = FacetDropdownCommonProps & {
  selectionMode: 'multiple';
  selectedIds: string[];
  onToggle: (value: string) => void;
};

export type FacetDropdownProps = FacetDropdownSingleProps | FacetDropdownMultipleProps;

const mapItems = (items: FacetDropdownItem[]): DropdownSelectItem[] => items.map((item) => ({
  id: item.id,
  label: item.label,
  color: item.color,
  description: item.description,
}));

export const FacetDropdown: React.FC<FacetDropdownProps> = (props) => {
  if (props.selectionMode === 'multiple' && props.items.length === 0) {
    return null;
  }

  if (props.selectionMode === 'multiple') {
    return (
      <DropdownSelect
        label={props.label}
        menuTitle={props.label}
        items={mapItems(props.items)}
        emptyLabel={props.emptyLabel}
        triggerClassName={props.className}
        selectionMode="multiple"
        selectedIds={props.selectedIds}
        onToggle={props.onToggle}
      />
    );
  }

  return (
    <DropdownSelect
      label={props.label}
      menuTitle={props.label}
      items={mapItems(props.items)}
      emptyLabel={props.emptyLabel}
      triggerClassName={props.className}
      selectedId={props.selectedId}
      onSelect={props.onSelect}
      clearable
    />
  );
};
