import { useRef, useState, type ChangeEvent } from 'react';
import { Download, Upload } from 'lucide-react';
import { downloadWorkspace, importWorkspaceFile } from '../../lib/workspaceApi';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { Workspace } from '../../types/workspace';

const cardClassName = 'rounded-[20px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-5';
const buttonClassName =
  'inline-flex shrink-0 items-center gap-2 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2 text-[13px] font-bold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-55';

const getErrorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

interface SettingsDataPanelProps {
  onWorkspaceImported: (workspace: Workspace) => Promise<void>;
}

export const SettingsDataPanel = ({ onWorkspaceImported }: SettingsDataPanelProps) => {
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (caughtError) {
      setError(getErrorMessage(caughtError));
    } finally {
      setIsBusy(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Permite volver a elegir el mismo fichero.
    event.target.value = '';
    if (!file) return;
    void run(async () => onWorkspaceImported(await importWorkspaceFile(file)));
  };

  return (
    <div className="space-y-5">
      <section className={cardClassName}>
        <div className="flex items-center justify-between gap-6">
          <div>
            <p className="text-[15px] font-bold text-[var(--text-primary)]">Import a workspace</p>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              Adds a new workspace from a <code>.taskflow.json</code> file. Nothing you already have is replaced.
            </p>
          </div>
          <button type="button" className={buttonClassName} disabled={isBusy} onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} />
            Import file
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Workspace file"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </section>

      <section className={cardClassName}>
        <p className="text-[15px] font-bold text-[var(--text-primary)]">Export a workspace</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Saves its widgets, tasks, workflows and calendar to a file. AI chat history is left out.
        </p>
        <ul className="mt-4 divide-y divide-[var(--border-color)]">
          {workspaces.map((workspace) => (
            <li key={workspace.id} className="flex items-center justify-between gap-4 py-2.5">
              <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">{workspace.name}</span>
              <button
                type="button"
                className={buttonClassName}
                disabled={isBusy}
                aria-label={`Export ${workspace.name}`}
                onClick={() => void run(() => downloadWorkspace(workspace))}
              >
                <Download size={14} />
                Export
              </button>
            </li>
          ))}
          {workspaces.length === 0 ? (
            <li className="py-2.5 text-[13px] text-[var(--text-secondary)]">There are no workspaces to export.</li>
          ) : null}
        </ul>
      </section>

      <p className="px-1 text-[12px] text-[var(--text-secondary)]">
        TaskFlow also backs up all your data on this computer once a day.
      </p>

      {error ? (
        <p role="alert" className="rounded-[16px] border border-[var(--border-color)] bg-[var(--bg-surface-hover)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
          {error}
        </p>
      ) : null}
    </div>
  );
};
