import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ConfirmDialog } from './dialog';

it('unlocks a dangerous action only after the exact name is typed', async () => {
  const confirm = vi.fn();
  render(<ConfirmDialog open onOpenChange={() => undefined} title="Delete Website?" description="This cannot be undone." action="Delete project" typeToConfirm="Website" onConfirm={confirm} />);
  const button = screen.getByRole('button', { name: 'Delete project' });
  await userEvent.type(screen.getByRole('textbox'), 'website');
  expect(button).toBeDisabled();
  await userEvent.clear(screen.getByRole('textbox'));
  await userEvent.type(screen.getByRole('textbox'), 'Website');
  await userEvent.click(button);
  expect(confirm).toHaveBeenCalledOnce();
});
