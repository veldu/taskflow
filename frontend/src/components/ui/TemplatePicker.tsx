import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import { createWorkspaceFromTemplate, fetchWorkspaceTemplates, type WorkspaceTemplate } from '../../lib/workspaceApi';
import type { Workspace } from '../../types/workspace';

const cardStyle = {
  background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.62)',
  borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.74)',
  boxShadow: '0 28px 56px -28px rgba(15,23,42,0.4), 0 14px 26px -18px rgba(15,23,42,0.22)',
};

interface TemplatePickerProps {
  onBack: () => void;
  onWorkspaceCreated: (workspace: Workspace) => Promise<void>;
}

export const TemplatePicker = ({ onBack, onWorkspaceCreated }: TemplatePickerProps) => {
  const [templates, setTemplates] = useState<WorkspaceTemplate[]>([]);
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    fetchWorkspaceTemplates()
      .then((loadedTemplates) => {
        if (isCurrent) setTemplates(loadedTemplates);
      })
      .catch(() => {
        if (isCurrent) setError('Templates could not be loaded. Close this window and try again.');
      });
    return () => {
      isCurrent = false;
    };
  }, []);

  const handleSelect = async (templateId: string) => {
    setCreatingTemplateId(templateId);
    setError(null);
    try {
      await onWorkspaceCreated(await createWorkspaceFromTemplate(templateId));
    } catch {
      setError('The workspace could not be created. Try again.');
      setCreatingTemplateId(null);
    }
  };

  return (
    <>
      <div className="flex items-center gap-3 px-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to creation options"
          className="text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ArrowLeft size={16} />
        </button>
        <h2 className="text-[11px] font-bold uppercase tracking-[0.15em] text-[var(--text-secondary)]">
          Choose a template
        </h2>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-[16px] border px-4 py-3 text-[13px] text-[var(--text-primary)]" style={cardStyle}>
          {error}
        </p>
      ) : null}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((template) => (
          <button
            key={template.id}
            type="button"
            disabled={creatingTemplateId !== null}
            onClick={() => void handleSelect(template.id)}
            className="flex min-h-[160px] w-full flex-col items-start rounded-[24px] border p-5 text-left backdrop-blur-md transition-all duration-300 hover:-translate-y-1 disabled:pointer-events-none disabled:opacity-60"
            style={cardStyle}
          >
            <h3 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">{template.name}</h3>
            <p className="mt-1.5 text-[13px] leading-snug text-[var(--text-secondary)]">{template.description}</p>
            <ul className="mt-auto flex gap-3 pt-4 text-[var(--text-secondary)]">
              {template.widget_types.map((widgetType, index) => {
                const widget = WIDGET_CATALOG.find((definition) => definition.type === widgetType);
                if (!widget) return null;
                const Icon = widget.icon;
                return (
                  <li key={`${widgetType}-${index}`} title={widget.title}>
                    <Icon size={16} aria-label={widget.title} />
                  </li>
                );
              })}
            </ul>
          </button>
        ))}
      </div>
    </>
  );
};
