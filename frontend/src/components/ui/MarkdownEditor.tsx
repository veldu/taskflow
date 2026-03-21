import React from 'react';

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

const renderMarkdown = (markdown: string) => {
  const lines = escapeHtml(markdown).split('\n');
  const html = lines
    .map((line) => {
      if (!line.trim()) {
        return '<div class="h-3"></div>';
      }
      if (line.startsWith('### ')) {
        return `<h3 class="mb-2 text-sm font-bold text-[var(--text-primary)]">${line.slice(4)}</h3>`;
      }
      if (line.startsWith('## ')) {
        return `<h2 class="mb-2 text-base font-bold text-[var(--text-primary)]">${line.slice(3)}</h2>`;
      }
      if (line.startsWith('# ')) {
        return `<h1 class="mb-2 text-lg font-black text-[var(--text-primary)]">${line.slice(2)}</h1>`;
      }
      if (line.startsWith('- ')) {
        return `<li class="ml-5 list-disc text-[var(--text-secondary)]">${line.slice(2)}</li>`;
      }
      return `<p class="mb-2 text-sm leading-6 text-[var(--text-secondary)]">${line
        .replace(/\*\*(.+?)\*\*/g, '<strong class="text-[var(--text-primary)]">$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/`(.+?)`/g, '<code class="rounded bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] px-1 py-0.5 text-[var(--text-primary)]">$1</code>')}</p>`;
    })
    .join('');

  return { __html: html };
};

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({ value, onChange }) => {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-[220px] rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.58)] p-4 text-sm leading-6 text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none placeholder:text-[var(--text-secondary)]"
        placeholder="Write the task description in Markdown..."
      />
      <div
        className="min-h-[220px] rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.46)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
        dangerouslySetInnerHTML={renderMarkdown(value)}
      />
    </div>
  );
};
