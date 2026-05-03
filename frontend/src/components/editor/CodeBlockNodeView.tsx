import { useState } from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { AnimatePresence } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

export const CodeBlockNodeView = ({ node, updateAttributes, extension }: NodeViewProps) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const language = typeof node.attrs.language === 'string' ? node.attrs.language : null;
  const languages = extension.options.lowlight.listLanguages();

  const filteredLanguages = languages.filter((lang: string) =>
    lang.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <NodeViewWrapper className="code-block-container group relative my-6">
      <div className="absolute right-3 top-3 z-50" contentEditable={false}>
        <button
          type="button"
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-[11px] font-bold uppercase shadow-lg transition-all hover:brightness-105"
          style={{
            borderColor: 'var(--surface-border)',
            background: 'var(--surface-2)',
            color: 'var(--text-primary)',
          }}
        >
          {language || 'Auto'}
          <ChevronDown size={12} className={`transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
        </button>

        <AnimatePresence>
          {isDropdownOpen ? (
            <div
              className="absolute right-0 mt-2 flex w-48 origin-top-right flex-col overflow-hidden rounded-xl border shadow-2xl"
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              style={{
                borderColor: 'var(--surface-border)',
                background: 'var(--surface-3)',
              }}
            >
              <div
                className="border-b p-2"
                style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
              >
                <input
                  autoFocus
                  type="text"
                  placeholder="Search language..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="w-full rounded-md border px-2 py-1.5 text-[12px] outline-none"
                  style={{
                    borderColor: 'var(--surface-border)',
                    background: 'var(--surface-2)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="custom-scrollbar max-h-[200px] overflow-y-auto p-1">
                <button
                  type="button"
                  onClick={() => {
                    updateAttributes({ language: null });
                    setIsDropdownOpen(false);
                  }}
                  className="w-full rounded-lg px-3 py-2 text-left text-[11px] font-bold uppercase transition"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Auto
                </button>
                {filteredLanguages.map((lang: string) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      updateAttributes({ language: lang });
                      setIsDropdownOpen(false);
                      setSearch('');
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-[11px] transition-colors"
                    style={language === lang
                      ? { background: 'var(--accent-soft-bg)', color: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }
                      : { color: 'var(--text-secondary)' }}
                  >
                    {lang}
                  </button>
                ))}
                {filteredLanguages.length === 0 ? (
                  <div className="p-3 text-center text-[10px] italic text-[var(--text-secondary)]">No results</div>
                ) : null}
              </div>
            </div>
          ) : null}
        </AnimatePresence>
      </div>

      <pre
        className="min-h-[100px] overflow-x-auto rounded-[1.35rem] border p-4 pt-14 font-mono text-sm"
        style={{
          borderColor: 'var(--document-code-border)',
          background: `linear-gradient(180deg, var(--document-code-elevated-highlight) 0%, var(--document-code-elevated-bg) 100%)`,
          color: 'var(--document-text-primary)',
          boxShadow: 'var(--document-code-elevated-shadow)',
          backdropFilter: 'blur(22px) saturate(1.08)',
          WebkitBackdropFilter: 'blur(22px) saturate(1.08)',
        }}
      >
        <NodeViewContent as="div" className="font-mono whitespace-pre" />
      </pre>

      {isDropdownOpen ? (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setIsDropdownOpen(false)}
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        />
      ) : null}

      <style>{`
        .code-block-container .hljs-comment,
        .code-block-container .hljs-quote { color: #565f89; font-style: italic; }
        .code-block-container .hljs-keyword,
        .code-block-container .hljs-selector-tag { color: #bb9af7; }
        .code-block-container .hljs-string,
        .code-block-container .hljs-doctag { color: #9ece6a; }
        .code-block-container .hljs-title,
        .code-block-container .hljs-section,
        .code-block-container .hljs-name { color: #7aa2f7; }
        .code-block-container .hljs-variable,
        .code-block-container .hljs-template-variable { color: #e0af68; }
        .code-block-container .hljs-number,
        .code-block-container .hljs-literal { color: #ff9e64; }
        .code-block-container .hljs-function,
        .code-block-container .hljs-attr { color: #7eeaf2; }
        .code-block-container .hljs-punctuation { color: #89ddff; }
      `}</style>
    </NodeViewWrapper>
  );
};
