import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TemplatePicker } from '../../src/components/ui/TemplatePicker';
import { apiRequest } from '../../src/lib/apiClient';

vi.mock('../../src/lib/apiClient', () => ({ apiRequest: vi.fn() }));

const template = {
  id: 'study-plan',
  name: 'Study Plan',
  description: 'Organise subjects.',
  widget_types: ['calendar', 'kanban'],
};

describe('TemplatePicker', () => {
  afterEach(() => vi.mocked(apiRequest).mockReset());

  it('creates a workspace from the chosen template', async () => {
    const workspace = { id: 'workspace-1' };
    const onWorkspaceCreated = vi.fn().mockResolvedValue(undefined);
    vi.mocked(apiRequest).mockResolvedValueOnce([template]).mockResolvedValueOnce(workspace);
    render(<TemplatePicker onBack={vi.fn()} onWorkspaceCreated={onWorkspaceCreated} />);

    await userEvent.click(await screen.findByRole('button', { name: /Study Plan/ }));

    expect(apiRequest).toHaveBeenLastCalledWith('/workspace-templates/study-plan/workspaces', { method: 'POST' });
    expect(onWorkspaceCreated).toHaveBeenCalledWith(workspace);
  });

  it('shows an error and lets the user retry when creation fails', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce([template]).mockRejectedValueOnce(new Error('offline'));
    render(<TemplatePicker onBack={vi.fn()} onWorkspaceCreated={vi.fn()} />);

    await userEvent.click(await screen.findByRole('button', { name: /Study Plan/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be created');
    expect(screen.getByRole('button', { name: /Study Plan/ })).toBeEnabled();
  });
});
