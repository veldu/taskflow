export type DocumentContent = Record<string, unknown>;
export type DocumentPresentation = Record<string, unknown>;
export type DocumentOutlineItem = {
  id: string;
  text: string;
  level: 1 | 2 | 3;
};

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

export const areDocumentContentsEqual = (left: unknown, right: unknown): boolean => (
  JSON.stringify(normalizeDocumentContent(left)) === JSON.stringify(normalizeDocumentContent(right))
);

export const normalizeDocumentPresentation = (value: unknown): DocumentPresentation => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return createDefaultDocumentPresentation();
  }

  return {
    ...createDefaultDocumentPresentation(),
    ...(value as Record<string, unknown>),
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

const extractTextFromNode = (node: unknown): string => {
  if (!isRecord(node)) {
    return '';
  }

  const directText = typeof node.text === 'string' ? node.text : '';
  const children = Array.isArray(node.content) ? node.content : [];
  const childText = children.map(extractTextFromNode).join('');

  return `${directText}${childText}`;
};

export const extractDocumentOutline = (value: unknown): DocumentOutlineItem[] => {
  const content = normalizeDocumentContent(value);
  const rootChildren = Array.isArray(content.content) ? content.content : [];
  const outline: DocumentOutlineItem[] = [];
  let headingIndex = 0;

  const walk = (node: unknown) => {
    if (!isRecord(node)) {
      return;
    }

    if (node.type === 'heading') {
      const rawLevel = typeof node.attrs === 'object' && node.attrs && !Array.isArray(node.attrs)
        ? (node.attrs as Record<string, unknown>).level
        : null;
      const level = rawLevel === 1 || rawLevel === 2 || rawLevel === 3 ? rawLevel : null;
      const text = extractTextFromNode(node).replace(/\s+/g, ' ').trim();

      if (level && text) {
        outline.push({
          id: `heading-${headingIndex}`,
          text,
          level,
        });
        headingIndex += 1;
      }
    }

    const children = Array.isArray(node.content) ? node.content : [];
    for (const child of children) {
      walk(child);
    }
  };

  for (const child of rootChildren) {
    walk(child);
  }

  return outline;
};
