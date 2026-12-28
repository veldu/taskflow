import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsDataPanel } from '../../src/components/ui/SettingsDataPanel';
import { apiRequest } from '../../src/lib/apiClient';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import { createWorkspace } from '../helpers/fixtures';

vi.mock('../../src/lib/apiClient', () => ({ apiRequest: vi.fn() }));

describe('SettingsDataPanel', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset();
    useWorkspaceStore.setState({ workspaces: [createWorkspace({ id: 'workspace-1', name: 'Mi / Espacio' })] });
  });

  it('downloads the exported workspace with a safe file name', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ format: 'taskflow-workspace' });
    URL.createObjectURL = vi.fn(() => 'blob:export');
    URL.revokeObjectURL = vi.fn();
    let fileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
      fileName = this.download;
    });
    render(<SettingsDataPanel onWorkspaceImported={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Export Mi / Espacio' }));

    await waitFor(() => expect(fileName).toBe('Mi-Espacio.taskflow.json'));
    expect(apiRequest).toHaveBeenCalledWith('/workspaces/workspace-1/export');
  });

  it('opens the imported workspace', async () => {
    const imported = createWorkspace({ id: 'workspace-2' });
    const onWorkspaceImported = vi.fn().mockResolvedValue(undefined);
    vi.mocked(apiRequest).mockResolvedValue(imported);
    render(<SettingsDataPanel onWorkspaceImported={onWorkspaceImported} />);

    await userEvent.upload(screen.getByLabelText('Workspace file'), new File(['{"version":1}'], 'a.json', { type: 'application/json' }));

    await waitFor(() => expect(onWorkspaceImported).toHaveBeenCalledWith(imported));
  });

  it('explains when the file is not a workspace', async () => {
    render(<SettingsDataPanel onWorkspaceImported={vi.fn()} />);

    await userEvent.upload(screen.getByLabelText('Workspace file'), new File(['nope'], 'a.json', { type: 'application/json' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('not a TaskFlow workspace');
    expect(apiRequest).not.toHaveBeenCalled();
  });
});
