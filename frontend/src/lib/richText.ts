export const htmlToPlainText = (value: string): string => {
  if (!value) {
    return '';
  }

  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(value, 'text/html');
    return (doc.body.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
};

export const isRichTextHtmlEmpty = (value: string): boolean => htmlToPlainText(value).length === 0;
