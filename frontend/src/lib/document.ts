export type DocumentContent = Record<string, unknown>;
export type DocumentPresentation = Record<string, unknown>;

export const createEmptyDocumentContent = (): DocumentContent => ({
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'paragraph',
    },
  ],
});

export const createDefaultDocumentPresentation = (): DocumentPresentation => ({
  width: 'normal',
  showOutline: true,
  showBacklinks: true,
});

export const normalizeDocumentContent = (value: unknown): DocumentContent => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return createEmptyDocumentContent();
  }

  const record = value as Record<string, unknown>;
  const rawContent = Array.isArray(record.content)
    ? record.content
    : Array.isArray(record.children)
      ? record.children
      : [];

  return {
    type: 'doc',
    version: 1,
    content: rawContent.length > 0 ? rawContent : [{ type: 'paragraph' }],
  };
};

export const normalizeDocumentPresentation = (value: unknown): DocumentPresentation => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return createDefaultDocumentPresentation();
  }

  return {
    ...createDefaultDocumentPresentation(),
    ...(value as Record<string, unknown>),
  };
};
