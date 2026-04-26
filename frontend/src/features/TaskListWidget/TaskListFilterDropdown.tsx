import React from 'react';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';

export interface TaskListFilterDropdownItem {
  id: string;
  label: string;
  description?: string;
  color?: string;
}

type TaskListFilterDropdownCommonProps = {
  className?: string;
  dropdownId: string;
  emptyLabel: string;
  items: TaskListFilterDropdownItem[];
  label: string;
  menuTitle: string;
};

type TaskListFilterDropdownSingleProps = TaskListFilterDropdownCommonProps & {
  selectionMode?: 'single';
  selectedId: string | null;
  onSelect: (value: string | null) => void;
};

type TaskListFilterDropdownMultipleProps = TaskListFilterDropdownCommonProps & {
  selectionMode: 'multiple';
  selectedIds: string[];
  onToggle: (value: string) => void;
};

export type TaskListFilterDropdownProps = TaskListFilterDropdownSingleProps | TaskListFilterDropdownMultipleProps;

const mapItems = (items: TaskListFilterDropdownItem[]): DropdownSelectItem[] => items.map((item) => ({
  id: item.id,
  label: item.label,
  description: item.description,
  color: item.color,
}));

export const TaskListFilterDropdown: React.FC<TaskListFilterDropdownProps> = (props) => {
  if (props.selectionMode === 'multiple' && props.items.length === 0) {
    return null;
  }

  if (props.selectionMode === 'multiple') {
    return (
      <DropdownSelect
        label={props.label || undefined}
        menuTitle={props.menuTitle}
        items={mapItems(props.items)}
        emptyLabel={props.emptyLabel}
        triggerClassName={props.className}
        triggerAriaLabel={props.dropdownId}
        selectionMode="multiple"
        selectedIds={props.selectedIds}
        onToggle={props.onToggle}
      />
    );
  }

  return (
    <DropdownSelect
      label={props.label || undefined}
      menuTitle={props.menuTitle}
      items={mapItems(props.items)}
      emptyLabel={props.emptyLabel}
      triggerClassName={props.className}
      triggerAriaLabel={props.dropdownId}
      selectedId={props.selectedId}
      onSelect={props.onSelect}
      clearable
    />
  );
};
