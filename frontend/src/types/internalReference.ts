import type { LucideIcon } from 'lucide-react';
import type { EventEntity, InitiativeEntity } from './temporal';
import type { TaskEntity, WidgetInstance } from './widget';

export type InternalReferenceKind = 'widget' | 'task' | 'epic' | 'event';

export type InternalReferenceChipPayload = {
  targetKind: InternalReferenceKind;
  targetId: string;
  workspaceId: string;
  labelSnapshot: string;
  typeSnapshot: string;
  widgetTypeSnapshot?: string | null;
};

export type WorkspaceEntitySearchResult =
  | {
    id: string;
    kind: 'widget';
    primaryLabel: string;
    secondaryLabel: string;
    score: number;
    icon: LucideIcon;
    widget: WidgetInstance;
    reference: InternalReferenceChipPayload;
  }
  | {
    id: string;
    kind: 'task';
    primaryLabel: string;
    secondaryLabel: string;
    score: number;
    icon: LucideIcon;
    task: TaskEntity;
    reference: InternalReferenceChipPayload;
  }
  | {
    id: string;
    kind: 'epic';
    primaryLabel: string;
    secondaryLabel: string;
    score: number;
    icon: LucideIcon;
    epic: InitiativeEntity;
    reference: InternalReferenceChipPayload;
  }
  | {
    id: string;
    kind: 'event';
    primaryLabel: string;
    secondaryLabel: string;
    score: number;
    icon: LucideIcon;
    event: EventEntity;
    reference: InternalReferenceChipPayload;
  };
