import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import App from './App';

// jsdom does not implement the browser dialog API; real Electron checks cover modal behavior.
beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

beforeEach(() => {
  localStorage.clear();
  // Keep the dashboard on its saved exchange rate without contacting a live service.
  vi.spyOn(window, 'fetch').mockResolvedValue(new Response(null, { status: 503 }));
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

async function renderWorkspace() {
  await act(async () => {
    render(<StrictMode><App /></StrictMode>);
  });
}

test('Projects is the dashboard name and the old name still finds it', async () => {
  await renderWorkspace();
  const heading = screen.getByRole('heading', { name: /workflow\s*y/i });
  expect(heading).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Projects' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Projects' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(screen.getByRole('button', { name: 'Search workspace' }));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Schedule' } });
  expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Projects');
});

test('dashboard filters narrow the list and workspace search still opens a hidden project', async () => {
  localStorage.setItem('wizard-schedules', JSON.stringify([
    { id: 1, name: 'April', start: '01/03/2024', deadline: '01/04/2024', price: '100', paid: false },
    { id: 2, name: 'May', start: '01/03/2024', deadline: '01/05/2024', price: '200', paid: true },
  ]));
  await renderWorkspace();
  const filter = screen.getByRole('button', { name: /Unpaid 1/ });
  fireEvent.click(filter);
  expect(filter).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('heading', { name: 'May' })).not.toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  const search = screen.getByRole('combobox', { name: 'Search workspace' });
  expect(search).toHaveFocus();
  fireEvent.change(search, { target: { value: 'May' } });
  fireEvent.keyDown(search, { key: 'Enter' });
  expect(screen.getByRole('dialog', { name: 'May' })).toBeInTheDocument();
  expect(filter).toHaveAttribute('aria-pressed', 'true');
});

test('workspace search supports arrow selection and Escape returns to the opener', async () => {
  await renderWorkspace();
  const opener = screen.getByRole('button', { name: 'Search workspace' });
  opener.focus();
  fireEvent.click(opener);
  const box = screen.getByRole('combobox', { name: 'Search workspace' });
  fireEvent.keyDown(box, { key: 'ArrowDown' });
  expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Payments');
  fireEvent.keyDown(box, { key: 'Escape' });
  expect(opener).toHaveFocus();
});

test.each(['Cancel', 'Close', 'Escape', 'Delete project'])('in-app project deletion via %s preserves the correct data', async (action) => {
  const confirmed = action === 'Delete project';
  const projects = [
    { id: 101, name: 'Alrudhaa', start: '20/03/2026', deadline: '09/04/2026', payments: [{ id: 'payment-1', amount: 500, currency: 'EGP' }] },
    { id: 102, name: 'Creativia', start: '22/09/2026', deadline: '23/09/2026' },
  ];
  const notes = {
    101: [{ id: 'note-1', text: 'Project details', done: false }],
    102: [{ id: 'note-2', text: 'Keep these notes', done: false }],
  };
  localStorage.setItem('wizard-schedules', JSON.stringify(projects));
  localStorage.setItem('wizard-schedules-project-notes', JSON.stringify(notes));
  const nativeConfirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await renderWorkspace();

  const projectCard = screen.getByRole('heading', { name: 'Alrudhaa' }).closest('article');
  const actions = within(projectCard!).getByLabelText('More actions for Alrudhaa');
  fireEvent.click(actions);
  fireEvent.click(within(projectCard!).getByRole('button', { name: 'Delete' }));

  const dialog = screen.getByRole('dialog', { name: 'Delete project?' });
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  expect(dialog).toHaveTextContent('Alrudhaa');
  expect(dialog).toHaveTextContent('notes and payment records');
  expect(dialog).toHaveTextContent('cannot be undone');
  expect(JSON.parse(localStorage.getItem('wizard-schedules')!)).toEqual(projects);
  expect(JSON.parse(localStorage.getItem('wizard-schedules-project-notes')!)).toEqual(notes);

  if (action === 'Escape') {
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
  } else {
    fireEvent.click(within(dialog).getByRole('button', { name: action === 'Close' ? 'Cancel project deletion' : action }));
  }

  expect(nativeConfirm).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('wizard-schedules')!)).toEqual(confirmed ? [projects[1]] : projects);
  expect(JSON.parse(localStorage.getItem('wizard-schedules-project-notes')!)).toEqual(confirmed ? { 102: notes[102] } : notes);
  expect(screen.getByRole('heading', { name: 'Creativia' })).toBeInTheDocument();
  if (confirmed) {
    expect(screen.getByRole('region', { name: 'Projects' })).toHaveFocus();
    expect(screen.queryByRole('heading', { name: 'Alrudhaa' })).not.toBeInTheDocument();
  } else {
    expect(screen.getByRole('heading', { name: 'Alrudhaa' })).toBeInTheDocument();
  }
});
