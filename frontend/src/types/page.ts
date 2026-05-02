import type { DocumentContent, DocumentPresentation } from '../lib/document';

export type PageKind = 'whiteboard' | 'document';

export interface PageDocumentState {
  page_id: string;
  content: DocumentContent;
  presentation: DocumentPresentation;
}

export interface WorkspacePage {
  id: string;
  workspace_id: string;
  parent_page_id: string | null;
  kind: PageKind;
  title: string;
  icon: string | null;
  position: number;
  archived_at: string | null;
  updated_at: string;
  document_state?: PageDocumentState | null;
}
