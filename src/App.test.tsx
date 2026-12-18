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

test('Snippets sort favorites first and alphabetize each group without reordering saved data', async () => {
  const key = 'wizard-schedule-snippets';
  const items = ['Beta', 'Zulu', 'Alpha', 'Gamma'].map(title => ({
    id: title, title, category: 'General', content: 'test', favorite: title === 'Gamma' || title === 'Zulu',
  }));
  localStorage.setItem('wizard-schedules-active-tab', 'snippets');
  localStorage.setItem(key, JSON.stringify(items));
  await renderWorkspace();
  const library = within(screen.getByRole('complementary', { name: 'Snippet library' }));
  const order = () => library.getAllByRole('button', { name: /^Favorite / }).map(b => b.getAttribute('aria-label')?.slice(9));
  expect(order()).toEqual(['Gamma', 'Zulu', 'Alpha', 'Beta']);
  fireEvent.click(library.getByRole('button', { name: 'Favorite Beta' }));
  expect(order()).toEqual(['Beta', 'Gamma', 'Zulu', 'Alpha']);
  fireEvent.click(library.getByRole('button', { name: 'Favorite Gamma' }));
  expect(order()).toEqual(['Beta', 'Zulu', 'Alpha', 'Gamma']);
  fireEvent.click(library.getByRole('button', { name: 'Favorites' }));
  expect(order()).toEqual(['Beta', 'Zulu']);
  expect(JSON.parse(localStorage.getItem(key)!).map((s: { id: string }) => s.id)).toEqual(items.map(s => s.id));
});

test('Snippet favorites are saved by ID and work with language, category and search', async () => {
  const key = 'wizard-schedule-snippets';
  const item = { title: 'Checkout', category: 'Shop', content: "add_filter('states', 'custom_states');" };
  const items = [
    { ...item, id: '1' },
    { ...item, id: '2' },
    { ...item, id: '3', favorite: true, language: 'text' },
    { ...item, id: '4', favorite: true, category: 'General' },
    { ...item, id: '5', favorite: true, title: 'Shipping' },
  ];
  localStorage.setItem('wizard-schedules-active-tab', 'snippets');
  localStorage.setItem(key, JSON.stringify(items));
  await renderWorkspace();
  const library = within(screen.getByRole('complementary', { name: 'Snippet library' }));
  const filter = library.getByRole('button', { name: 'Favorites' });
  const star = library.getAllByRole('button', { name: 'Favorite Checkout', pressed: false })[0];
  fireEvent.click(star);
  expect(star).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Export Selected' })).toBeDisabled();
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([{ ...items[0], favorite: true }, ...items.slice(1)]);
  fireEvent.click(filter);
  expect(library.getByText('4 shown')).toBeVisible();
  fireEvent.click(screen.getByRole('combobox', { name: 'Filter by language' }));
  fireEvent.click(screen.getByRole('option', { name: 'PHP' }));
  fireEvent.click(screen.getByRole('combobox', { name: 'Filter by category' }));
  fireEvent.click(screen.getByRole('option', { name: 'Shop' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Checkout' } });
  expect(library.getByText('1 shown')).toBeVisible();
  fireEvent.click(star);
  expect(library.getByText('0 shown')).toBeVisible();
  expect(JSON.parse(localStorage.getItem(key)!)[0]).toEqual({ ...items[0], favorite: false });
  fireEvent.click(filter);
  expect(library.getByText('2 shown')).toBeVisible();
});

test('Snippet language filters respect overrides and combine with category and search', async () => {
  localStorage.setItem('wizard-schedules-active-tab', 'snippets');
  const code = "add_filter('woocommerce_states', 'custom_states');";
  localStorage.setItem('wizard-schedule-snippets', JSON.stringify([
    { id: '1', title: 'Checkout', category: 'Shop', content: code },
    { id: '2', title: 'Example', category: 'Shop', content: code, language: 'text' },
    { id: '3', title: 'Shipping', category: 'Shop', content: 'add_action("init", setup);' },
    { id: '4', title: 'Global', category: 'General', content: code },
  ]));
  await renderWorkspace();
  const choose = (filter: string, name: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by ' + filter }));
    fireEvent.click(screen.getByRole('option', { name }));
  };
  const library = within(screen.getByRole('complementary', { name: 'Snippet library' }));
  choose('language', 'PHP');
  expect(library.getByText('3 shown')).toBeVisible();
  expect(library.queryByText('Example')).toBeNull();
  choose('category', 'Shop');
  expect(library.getByText('2 shown')).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'woocommerce_states' } });
  expect(library.getByText('1 shown')).toBeVisible();
  expect(library.getByText('Checkout')).toBeVisible();
  choose('language', 'Plain text');
  expect(library.getByText('Example')).toBeVisible();
  expect(library.queryByText('Checkout')).toBeNull();
  choose('language', 'CSS');
  expect(library.getByText('No snippets found.')).toBeVisible();
  choose('language', 'All languages');
  expect(library.getByText('2 shown')).toBeVisible();
});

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

test('Payments cancels or deletes a manual entry and preserves linked projects for restore', async () => {
  const project = {
    id: 42, name: 'Sample project', price: '150', currency: 'USD', start: '01/01/2026', deadline: '01/01/2027',
    payments: [{ id: 'deposit', amount: 25, currency: 'USD' }],
    paymentReminder: { dueAt: '2035-01-01T07:00:00.000Z', repeat: '' },
  };
  localStorage.setItem('wizard-schedules', JSON.stringify([project]));
  localStorage.setItem('wizard-schedules-payments', JSON.stringify([{
    id: 'lent-1', kind: 'lent', text: 'Train fare', person: 'Ada', currency: 'USD', cents: 2000,
    notes: '', history: [], dueAt: '', repeat: '',
  }]));
  localStorage.setItem('wizard-schedules-active-tab', 'payments');
  await renderWorkspace();
  const remove = await screen.findByRole('button', { name: 'Delete Train fare' });
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(remove).toBeInTheDocument();
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole('button', { name: 'Delete entry' }));
  expect(localStorage.getItem('wizard-schedules-payments')).toEqual('[]');
  expect(remove).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Remove Sample project from Payments' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('clear its payment reminder');
  fireEvent.click(screen.getByRole('button', { name: 'Remove from Payments' }));
  expect(screen.queryByText('Sample project')).not.toBeInTheDocument();
  const savedProject = () => JSON.parse(localStorage.getItem('wizard-schedules')!)[0];
  expect(savedProject()).toMatchObject({ ...project, paymentReminder: null, removedFromPayments: true });

  const status = screen.getByRole('combobox', { name: 'Filter by status' });
  fireEvent.click(status);
  fireEvent.keyDown(status, { key: 'Escape' });
  expect(status).toHaveAttribute('aria-expanded', 'false');
  fireEvent.keyDown(status, { key: 'ArrowDown' });
  fireEvent.keyDown(status, { key: 'End' });
  fireEvent.keyDown(status, { key: 'Enter' });
  expect(status).toHaveTextContent('Removed projects');
  fireEvent.click(screen.getByRole('button', { name: 'Restore Sample project to Payments' }));
  expect(savedProject()).toMatchObject({ payments: project.payments, removedFromPayments: false });
  expect(screen.getByRole('button', { name: 'Manage Sample project' })).toBeInTheDocument();
});

test('Collaborator payments track both directions under one filter and accept Arabic amounts', async () => {
  localStorage.setItem('wizard-schedules-unpaid-currency', 'EGP');
  localStorage.setItem('wizard-schedules-active-tab', 'payments');
  await renderWorkspace();
  const button = (name: string) => screen.getByRole('button', { name });
  const choose = (field: string, name: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: field }));
    fireEvent.click(screen.getByRole('option', { name }));
  };
  for (const [description, direction, amount] of [
    ['باقي حساب موقع Travel', 'To pay', '٤٬٠٠٠'],
    ['تصميم جديد', 'To receive', '٥٠٠٫٢٥'],
  ]) {
    fireEvent.click(button('Add entry'));
    choose('Type', 'Collaborator payment');
    choose('Direction', direction);
    expect(screen.getByRole('combobox', { name: 'Direction' })).toHaveTextContent(direction);
    fireEvent.change(screen.getByRole('combobox', { name: 'Contact' }), { target: { value: 'أحمد' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: description } });
    fireEvent.change(screen.getByLabelText('Total amount'), { target: { value: amount } });
    fireEvent.click(button('Save entry'));
    fireEvent.click(button('Close payment'));
  }
  choose('Filter by type', 'Collaborator payment');
  const cards = within(screen.getByLabelText('Balances for matching entries')).getAllByRole('group');
  expect(cards[0]).toHaveTextContent('E£500.25');
  expect(cards[1]).toHaveTextContent('E£4,000');
  fireEvent.click(button('Manage تصميم جديد'));
  fireEvent.change(screen.getByLabelText('Amount (EGP)'), { target: { value: '١٠٠' } });
  fireEvent.click(button('Record payment'));
  expect(cards[0]).toHaveTextContent('E£400.25');
  expect(cards[1]).toHaveTextContent('E£4,000');
});

test('one Loan filter preserves both legacy directions and changing direction moves only the remaining balance', async () => {
  const base = { person: 'Ada', notes: '', currency: 'USD', cents: 2400, dueAt: '', repeat: '', history: [] };
  const payment = { id: 'p', cents: 400, date: '2026-01-01', note: 'Deposit', kind: 'payment' };
  const entries = [
    { ...base, kind: 'borrowed', id: 'one', text: 'Rent', history: [payment] },
    { ...base, kind: 'lent', id: 'two', text: 'Lunch' },
    { ...base, kind: 'collaborator', id: 'three', text: 'Logo', collaboratorDirection: 'receive' },
  ];
  localStorage.setItem('wizard-schedules-active-tab', 'payments');
  localStorage.setItem('wizard-schedules-payments', JSON.stringify(entries));
  await renderWorkspace();
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const select = (name: string) => screen.getByRole('combobox', { name });
  const choose = (name: string) => fireEvent.click(screen.getByRole('option', { name }));
  fireEvent.click(select('Filter by type'));
  choose('Loan');
  expect(screen.queryByText('Logo')).toBeNull();
  const cards = within(screen.getByLabelText('Balances for matching entries')).getAllByRole('group');
  expect(cards[0]).toHaveTextContent('$24');
  expect(cards[1]).toHaveTextContent('$20');
  click('Manage Rent');
  click('Edit entry');
  expect(select('Type')).toHaveTextContent('Loan');
  expect(select('Direction')).toHaveTextContent('To pay');
  fireEvent.click(select('Direction'));
  choose('To receive');
  click('Save changes');
  click('Close payment');
  expect(cards[0]).toHaveTextContent('$44');
  expect(cards[1]).toHaveTextContent('$0');
  const saved = JSON.parse(localStorage.getItem('wizard-schedules-payments')!);
  expect(saved[0]).toMatchObject({ direction: 'receive', kind: 'lent', history: [payment] });
  expect(saved.slice(1)).toEqual(entries.slice(1));
  click('Add entry');
  expect(select('Type')).toHaveTextContent('Loan');
  expect(select('Direction')).toHaveTextContent('To receive');
  fireEvent.click(select('Type'));
  expect(screen.getAllByRole('option').map(item => item.textContent)).toEqual([
    'Client payment', 'Collaborator payment', 'Refund', 'Loan', 'Bill',
  ]);
  choose('Bill');
  expect(select('Direction')).toHaveTextContent('To pay');
  fireEvent.click(select('Direction'));
  choose('To receive');
  fireEvent.click(select('Type'));
  choose('Collaborator payment');
  expect(select('Direction')).toHaveTextContent('To receive');
});

test('Payments balance cards filter projects and manual entries, combine with status and reset', async () => {
  localStorage.setItem('wizard-schedules-active-tab', 'payments');
  localStorage.setItem('wizard-schedules-unpaid-currency', 'USD');
  localStorage.setItem('wizard-schedules', JSON.stringify([
    { id: 1, name: 'Design', price: '60', currency: 'USD', start: '01/01/2026', deadline: '01/01/2027' },
  ]));
  const base = { person: 'Ada', notes: '', history: [], dueAt: '', repeat: '', currency: 'USD', cents: 1000 };
  localStorage.setItem('wizard-schedules-payments', JSON.stringify([
    { ...base, id: 'a', kind: 'borrowed', text: 'Travel' },
    { ...base, id: 'b', kind: 'refund', direction: 'pay', text: 'Deposit', history: [{ cents: 300 }] },
    { ...base, id: 'c', kind: 'collaborator', collaboratorDirection: 'receive', text: 'Logo' },
  ]));
  await renderWorkspace();
  const choose = (filter: string, label: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by ' + filter }));
    fireEvent.click(screen.getByRole('option', { name: label }));
  };
  const visible = () => screen.getAllByRole('button', { name: /^Manage / }).map(b => b.getAttribute('aria-label'));
  const totals = screen.getByLabelText('Balances for matching entries');
  const receive = within(totals).getByRole('button', { name: /^To receive/ });
  const pay = within(totals).getByRole('button', { name: /^To pay/ });
  expect(screen.queryByRole('combobox', { name: 'Filter by direction' })).toBeNull();
  fireEvent.click(receive);
  expect(visible().sort()).toEqual(['Manage Design', 'Manage Logo']);
  expect(receive).toHaveAttribute('aria-pressed', 'true');
  expect(within(totals).getByRole('group', { name: 'To pay' })).toHaveTextContent('$17');
  fireEvent.click(pay);
  expect(receive).toHaveAttribute('aria-pressed', 'false');
  expect(within(totals).getByRole('group', { name: 'To receive' })).toHaveTextContent('$70');
  expect(pay).toHaveAttribute('aria-pressed', 'true');
  expect(visible().sort()).toEqual(['Manage Deposit', 'Manage Travel']);
  expect(totals).toHaveTextContent('$17');
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
  expect(screen.getByRole('combobox', { name: 'Direction' })).toHaveTextContent('To pay');
  fireEvent.click(screen.getByRole('button', { name: 'Close payment' }));
  choose('type', 'Refund');
  expect(visible()).toEqual(['Manage Deposit']);
  fireEvent.click(pay);
  expect(pay).toHaveAttribute('aria-pressed', 'false');
  expect(visible()).toEqual(['Manage Deposit']);
  fireEvent.click(receive);
  expect(receive).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Manage Deposit' })).toBeNull();
  choose('status', 'Settled');
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(receive).toHaveAttribute('aria-pressed', 'false');
  expect(visible()).toHaveLength(4);
});

test('payment drafts and pinned notes survive outside clicks and Escape', async () => {
  localStorage.setItem('wizard-schedules-active-tab', 'payments');
  localStorage.setItem('wizard-schedules-payments', JSON.stringify([{
    id: 'test', kind: 'lent', text: 'Travel', person: 'Ada', currency: 'USD', cents: 2500,
    notes: 'Flight\nHotel', history: [], dueAt: '', repeat: '',
  }]));
  await renderWorkspace();
  const button = (name: string) => screen.getByRole('button', { name });
  const backdrop = () => screen.getByRole('dialog').parentElement!;
  fireEvent.click(button('Manage Travel'));
  fireEvent.click(button('Edit entry'));
  const field = screen.getByLabelText('Notes (optional)') as HTMLTextAreaElement;
  const tools = () => screen.queryByRole('group', { name: 'Format notes' });
  expect(tools()).toBeNull();
  act(() => field.focus());
  expect(tools()).toBeInTheDocument();
  field.select();
  fireEvent.click(button('Numbered list'));
  field.setSelectionRange(0, 0);
  fireEvent.click(button('Move line down'));
  expect(field).toHaveValue('1. Hotel\n2. Flight');
  field.setSelectionRange(field.value.length, field.value.length);
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(field).toHaveValue('1. Hotel\n2. Flight\n3. ');
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(field).toHaveValue('1. Hotel\n2. Flight\n');
  field.select();
  fireEvent.click(button('Checklist'));
  fireEvent.click(backdrop());
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(field).toHaveValue('- [ ] Hotel\n- [ ] Flight\n');
  expect(button('Close payment')).toHaveFocus();
  expect(tools()).toBeNull();
  act(() => field.focus());
  fireEvent.click(button('Preview'));
  fireEvent.click(button('Check item 1'));
  fireEvent.click(button('Save changes'));
  fireEvent.click(button('Close payment'));
  expect(JSON.parse(localStorage.getItem('wizard-schedules-payments')!)[0].notes).toBe('- [x] Hotel\n- [ ] Flight');
  fireEvent.click(button('Notes for Travel'));
  fireEvent.click(backdrop());
  fireEvent.keyDown(button('Close notes'), { key: 'Escape' });
  expect(screen.getByRole('dialog')).toHaveTextContent('Hotel');
  fireEvent.click(button('Close notes'));
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('Payments combines currencies using the Projects rate and preserves original entries', async () => {
  localStorage.setItem('wizard-schedules-usd-egp-rate', '50');
  localStorage.setItem('wizard-schedules-unpaid-currency', 'EGP');
  localStorage.setItem('wizard-schedules-active-tab', 'payments');
  localStorage.setItem('wizard-schedules', JSON.stringify([
    { id: 42, name: 'Site', price: '80', currency: 'USD', start: '01/01/2026', deadline: '01/01/2027' },
  ]));
  const base = { person: 'Ada', notes: '', history: [], dueAt: '', repeat: '' };
  const entries = [
    { ...base, id: 'a', text: 'Refund', kind: 'refund', currency: 'EGP', cents: 200000,
      history: [{ kind: 'discount', cents: 5000 }, { kind: 'payment', cents: 10000 }] },
    { ...base, id: 'b', text: 'Loan', kind: 'lent', currency: 'USD', cents: 1000 },
    { ...base, id: 'c', text: 'Tickets', kind: 'bill', currency: 'USD', cents: 200 },
    { ...base, id: 'd', text: 'Taxi', kind: 'bill', currency: 'EGP', cents: 2500 },
  ];
  localStorage.setItem('wizard-schedules-payments', JSON.stringify(entries));
  await renderWorkspace();
  const totals = await screen.findByLabelText('Balances for matching entries');
  expect(totals).toHaveTextContent('E£6,350');
  expect(totals).toHaveTextContent('E£125');
  fireEvent.click(screen.getByRole('button', { name: 'USD' }));
  expect(totals).toHaveTextContent('$127');
  expect(totals).toHaveTextContent('$2.5');
  expect(totals).not.toHaveTextContent('E£');
  fireEvent.click(screen.getByRole('combobox', { name: 'Filter by contact' }));
  fireEvent.click(screen.getByRole('option', { name: 'Ada' }));
  expect(totals).toHaveTextContent('$47');
  expect(totals).toHaveTextContent('Total $50');
  expect(totals).toHaveTextContent('Received $2');
  expect(totals).toHaveTextContent('Discounts $1');
  fireEvent.click(screen.getByRole('button', { name: 'Hide amounts, names and websites' }));
  expect(totals).not.toHaveTextContent('$47');
  expect(totals.querySelector('[data-shape]')).toHaveAttribute('data-shape', '$00');
  const balance = within(totals).getAllByRole('button', { name: 'Reveal amount' })[0];
  fireEvent.click(balance);
  expect(balance).toHaveAccessibleName('$47');
  expect(within(totals).getByRole('button', { name: /To receive/i })).toHaveAttribute('aria-pressed', 'false');
  expect(totals).not.toHaveTextContent('$50');
  fireEvent.click(balance);
  expect(totals).not.toHaveTextContent(/[$£]/);
  const person = screen.getAllByRole('button', { name: 'Reveal contact' })[0];
  fireEvent.click(person);
  expect(person).toHaveAccessibleName('Ada');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.blur(person);
  expect(person).toHaveAccessibleName('Reveal contact');
  expect(JSON.parse(localStorage.getItem('wizard-schedules-payments')!)).toEqual(entries);
  fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
  expect(screen.getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'EGP' }));
  fireEvent.click(screen.getByRole('button', { name: 'Payments' }));
  expect(await screen.findByRole('button', { name: 'EGP' })).toHaveAttribute('aria-pressed', 'true');
});

test('privacy hides whole prices and reveals one project detail at a time without following hidden links', async () => {
  const url = 'shop.example.com';
  localStorage.setItem('wizard-schedules-clients', JSON.stringify([{ id: 7, name: 'Acme' }]));
  localStorage.setItem('wizard-schedules', JSON.stringify([{
    id: 42, name: 'Store', clientId: 7, url, price: '800', currency: 'EGP', start: '01/01/2026', deadline: '01/01/2027',
  }]));
  await renderWorkspace();
  const card = within(document.querySelector<HTMLElement>('.project-card')!);
  expect(card.getByRole('link', { name: url })).toHaveAttribute('href');
  fireEvent.click(screen.getByRole('button', { name: 'Hide amounts, names and websites' }));
  expect(localStorage.getItem('wizard-schedules-money-visible')).toBe('hidden');
  expect(screen.getByLabelText('Project overview')).not.toHaveTextContent(/[$£]/);
  const price = card.getByRole('button', { name: 'Reveal amount' });
  expect(price).not.toHaveTextContent('E£800');
  expect(price.querySelector('[data-shape]')).toHaveAttribute('data-shape', 'E£000');
  fireEvent.click(price);
  expect(price).toHaveAccessibleName('E£800');
  expect(screen.getByLabelText('Project overview')).not.toHaveTextContent('E£800');
  fireEvent.keyDown(price, { key: 'Escape' });
  expect(price).toHaveAccessibleName('Reveal amount');
  fireEvent.click(price);
  const name = card.getByRole('button', { name: 'Reveal client name' });
  const site = card.getByRole('button', { name: 'Reveal website' });
  expect(site).not.toHaveAttribute('href');
  expect(site).not.toHaveAttribute('title', url);
  fireEvent.click(name);
  expect(name).toHaveAccessibleName('Acme');
  expect(price).toHaveAccessibleName('Reveal amount');
  expect(site).not.toHaveAttribute('href');
  expect(fireEvent.click(site)).toBe(false);
  expect(name).toHaveAccessibleName('Reveal client name');
  expect(card.getByRole('link', { name: url })).toHaveAttribute('href');
  fireEvent.keyDown(site, { key: 'Escape' });
  expect(site).not.toHaveAttribute('href');
  fireEvent.click(screen.getByRole('button', { name: 'Show amounts, names and websites' }));
  expect(card.getByRole('link', { name: url })).toHaveAttribute('href');
  expect(card.getByText('E£800')).toBeInTheDocument();
});

test('project icons use different local planets even for repeated, private or missing sites', async () => {
  const urls = ['shop.example.com/private?query=42', 'shop.example.com', '', 'http://localhost:3000'];
  localStorage.setItem('wizard-schedules', JSON.stringify(urls.map((url, index) => ({
    id: index + 1, name: 'Site ' + index, url, start: '01/01/2026', deadline: '01/01/2027',
  }))));
  await renderWorkspace();
  const icons = document.querySelectorAll<HTMLElement>('.project-card .project-icon');
  expect(icons).toHaveLength(urls.length);
  expect(new Set(Array.from(icons, icon => icon.style.backgroundPosition)).size).toBe(urls.length);
  expect(document.querySelector('.project-card img, .project-card .project-favicon')).toBeNull();
  expect(window.fetch).not.toHaveBeenCalledWith('/api/project-icons', expect.anything());
  expect(screen.getByRole('link', { name: urls[0] })).toHaveAttribute('href', 'https://' + urls[0]);
});

test('project notes keep formatting and independent completion state after saving', async () => {
  localStorage.setItem('wizard-schedules', JSON.stringify([{
    id: 1, name: 'Studio', start: '01/01/2026', deadline: '01/01/2027',
    notes: [{ id: 'original', text: 'Review', done: false }],
  }]));
  await renderWorkspace();
  const button = (name: string) => screen.getByRole('button', { name });
  fireEvent.click(button('Edit'));
  const field = screen.getByRole('textbox', { name: 'Project note 1' }) as HTMLTextAreaElement;
  expect(screen.queryByRole('group', { name: 'Format notes' })).toBeNull();
  act(() => field.focus());
  field.select();
  fireEvent.click(button('Bold'));
  fireEvent.change(field, { target: { value: field.value + '\n- [ ] Send' } });
  fireEvent.click(button('Preview'));
  expect(screen.getByText('Review').tagName).toBe('STRONG');
  fireEvent.click(button('Save Changes'));
  fireEvent.click(button('Notes and payments for Studio'));
  expect(screen.getByText('Review').tagName).toBe('STRONG');
  fireEvent.click(button('Check item 2'));
  fireEvent.click(button('Mark note 1 done'));
  expect(JSON.parse(localStorage.getItem('wizard-schedules-project-notes')!)[1]).toEqual([
    { id: 'original', text: '**Review**\n- [x] Send', done: true },
  ]);
});

test('the same planet follows a project through search and into its notes', async () => {
  localStorage.setItem('wizard-schedules', JSON.stringify(['Store', 'Beauty'].map((name, index) => ({
    id: index + 1, name, url: 'shop.example.com', start: '01/01/2026', deadline: '01/01/2027',
  }))));
  await renderWorkspace();
  const button = screen.getByRole('button', { name: 'Beauty' });
  const icon = () => button.closest('article')!.querySelector<HTMLElement>('.project-icon')!;
  const position = icon().style.backgroundPosition;
  expect(position).not.toBe('');
  fireEvent.change(screen.getByPlaceholderText('Search projects'), { target: { value: 'Beauty' } });
  expect(document.querySelectorAll('.project-card')).toHaveLength(1);
  expect(icon().style.backgroundPosition).toBe(position);
  fireEvent.click(button);
  const dialog = screen.getByRole('dialog', { name: 'Beauty' });
  expect(dialog.querySelector<HTMLElement>('.project-icon')!.style.backgroundPosition).toBe(position);
});

test('Contacts finds and edits saved clients, filters by category and protects linked entries', async () => {
  localStorage.setItem('wizard-schedules-clients', JSON.stringify([{ id: 7, name: 'Ada' }, { id: 8, name: 'Lee' }]));
  localStorage.setItem('wizard-schedules-payments', JSON.stringify([{
    id: 'l', text: 'Trip', kind: 'lent', person: 'Ada', cents: 12500, currency: 'USD', history: [],
  }]));
  await renderWorkspace();
  fireEvent.click(screen.getAllByRole('button', { name: 'Contacts' })[0]);
  const dialog = within(await screen.findByRole('dialog', { name: 'Contacts' }));
  const button = (name: string) => dialog.getByRole('button', { name });
  fireEvent.click(button('Ada'));
  expect(button('Delete contact')).toBeDisabled();
  expect(dialog.getAllByText('$125')).toHaveLength(2);
  fireEvent.click(button('Edit contact'));
  fireEvent.change(dialog.getByPlaceholderText('Contact name'), {target: { value: 'Ada Lovelace' }});
  fireEvent.change(dialog.getByPlaceholderText('Phone number'), {target: { value: '010012345' }});
  fireEvent.click(dialog.getByRole('combobox', {name: 'Category'}));
  fireEvent.click(screen.getByRole('option', {name: 'Friends'}));
  fireEvent.click(button('Save changes'));
  expect(dialog.getByText('Ada Lovelace')).toBeVisible();
  expect(button('Delete contact')).toBeDisabled();
  fireEvent.click(button('Back'));
  fireEvent.click(dialog.getByRole('combobox', {name: 'Filter by category'}));
  fireEvent.click(screen.getByRole('option', {name: 'Friends'}));
  expect(dialog.queryByText('Lee')).toBeNull();
  fireEvent.change(dialog.getByRole('searchbox'), {target: {value: '12345'}});
  expect(button('Ada Lovelace')).toBeVisible();
  expect(JSON.parse(localStorage.getItem('wizard-schedules-payments')!)[0]).toMatchObject({person: 'Ada Lovelace', contactId: 7});
});

async function renderTasks() {
  localStorage.setItem('wizard-schedules-active-tab', 'todos');
  localStorage.setItem('wizard-schedules-todo-items', JSON.stringify([
    { id: 'a', text: 'Draft invoice', category: 'Studio', repeat: 'monthly', dueAt: '2030-01-01T08:00:00.000Z' },
    { id: 'b', text: 'Send invoice', category: 'Studio', done: true },
    { id: 'c', text: 'Book ticket', category: 'General', done: true },
  ]));
  await renderWorkspace();
  return within(screen.getByRole('region', { name: 'To-do list' }));
}

test('To-Do supports search, non-drag reordering, editing and adding to a filtered category', async () => {
  const view = await renderTasks();
  const button = (name: string) => view.getByRole('button', { name });
  fireEvent.change(view.getByRole('searchbox'), { target: { value: 'INVOICE' } });
  expect(view.getAllByRole('article')).toHaveLength(2);
  fireEvent.click(button('More actions for Send invoice'));
  fireEvent.click(button('Move up'));
  expect(view.getAllByRole('article')[0]).toHaveTextContent('Send invoice');
  fireEvent.click(button('Draft invoice'));
  const field = view.getByRole('textbox', { name: 'Task name' });
  fireEvent.change(field, { target: { value: '  ' } });
  expect(button('Save')).toBeDisabled();
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(button('Draft invoice')).toBeInTheDocument();
  fireEvent.change(field, { target: { value: 'Review invoice' } });
  fireEvent.click(button('Save'));
  expect(button('Review invoice')).toBeInTheDocument();
  expect(button('Edit reminder for Review invoice')).toHaveTextContent('monthly');
  fireEvent.click(view.getByRole('combobox', { name: 'Filter tasks by category' }));
  fireEvent.click(screen.getByRole('option', { name: 'Studio' }));
  fireEvent.change(view.getByRole('textbox', { name: 'New task' }), { target: { value: 'Call client' } });
  fireEvent.click(button('Add task'));
  expect(view.getAllByRole('article')[0]).toHaveTextContent('Call client');
  expect(view.getAllByRole('article')[0]).toHaveTextContent('Studio');
  expect(view.queryByText('Book ticket')).toBeNull();
});

test('clearing completed General tasks asks for confirmation and preserves other categories', async () => {
  const view = await renderTasks();
  fireEvent.click(view.getByRole('combobox', { name: 'Filter tasks by category' }));
  fireEvent.click(screen.getByRole('option', { name: 'General' }));
  const clear = view.getByRole('button', { name: 'Clear completed tasks' });
  fireEvent.click(clear);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(view.getByText('Book ticket')).toBeInTheDocument();
  fireEvent.click(clear);
  fireEvent.click(screen.getByRole('button', { name: 'Clear completed' }));
  expect(view.queryByText('Book ticket')).toBeNull();
  expect(view.getByText('Send invoice')).toBeInTheDocument();
});

test('To-Do previews formatting and saves checklist changes independently of task completion', async () => {
  const view = await renderTasks();
  const input = view.getByRole('textbox', { name: 'New task' });
  const button = (name: string) => view.getByRole('button', { name });
  expect(view.queryByRole('group', { name: 'Format task' })).toBeNull();
  act(() => input.focus());
  expect(view.getByRole('group', { name: 'Format task' })).toBeInTheDocument();
  act(() => input.blur());
  expect(view.queryByRole('group', { name: 'Format task' })).toBeNull();
  act(() => input.focus());
  fireEvent.change(input, { target: { value: 'Launch' } });
  fireEvent.click(button('Heading'));
  expect(input).toHaveValue('## Launch');
  fireEvent.change(input, { target: { value: '## Launch\n- [ ] Review **home page**' } });
  fireEvent.click(button('Preview'));
  expect(view.getByText('home page').tagName).toBe('STRONG');
  fireEvent.click(button('Add task'));
  expect(view.getByRole('textbox', { name: 'New task' })).toHaveValue('');
  const first = within(view.getAllByRole('article')[0]);
  fireEvent.click(first.getByRole('button', { name: 'Check item 2' }));
  expect(first.getByRole('checkbox')).not.toBeChecked();
  fireEvent.change(view.getByRole('searchbox'), { target: { value: 'review home' } });
  expect(view.getAllByRole('article')).toHaveLength(1);
  fireEvent.click(button('Launch Review home page'));
  const field = view.getByRole('textbox', { name: 'Task name' });
  expect(field).toHaveValue('## Launch\n- [x] Review **home page**');
  const editor = field as HTMLTextAreaElement;
  editor.setSelectionRange(editor.value.length, editor.value.length);
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(field).toHaveValue('## Launch\n- [x] Review **home page**\n- [ ] ');
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(first.getByRole('button', { name: 'Check item 2' })).toHaveAttribute('aria-pressed', 'true');
});

test('Payments builds a custom dynamic PDF invoice from filtered contacts or a single entry drawer', async () => {
  localStorage.setItem('wizard-schedules-active-tab', 'payments');
  localStorage.setItem('wizard-schedules-unpaid-currency', 'USD');
  localStorage.setItem('wizard-schedules-usd-egp-rate', '50');
  localStorage.setItem('wizard-schedules-clients', JSON.stringify([
    { id: 1, name: 'Mom', email: 'mom@example.com', phone: '010012345' },
  ]));
  localStorage.setItem('wizard-schedules-payments', JSON.stringify([
    {
      id: 'loan-1', kind: 'lent', text: 'Loan', person: 'Mom', contactId: 1, currency: 'EGP', cents: 40000,
      notes: '1. 200 OXI\n2. 100 NET\n3. 100 STOVE',
      history: [{ id: 'p1', kind: 'payment', cents: 20000, date: '2026-12-18', note: 'First half' }],
      dueAt: '', repeat: '',
    },
    {
      id: 'paid-1', kind: 'client', text: 'Settled Work', person: 'Mom', contactId: 1, currency: 'EGP', cents: 10000,
      notes: '',
      history: [{ id: 'p2', kind: 'payment', cents: 10000, date: '2026-12-10', note: '' }],
      dueAt: '', repeat: '',
    },
  ]));
  const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
  await renderWorkspace();

  // Filter by Mom and open Invoice from Payments header
  fireEvent.click(screen.getByRole('combobox', { name: 'Filter by contact' }));
  fireEvent.click(screen.getByRole('option', { name: 'Mom' }));
  fireEvent.click(screen.getByRole('button', { name: 'Invoice' }));

  const dialog = within(screen.getByRole('dialog', { name: 'Payment invoice' }));
  const preview = within(dialog.getByLabelText('Invoice preview'));
  expect(preview.getByText('Mom')).toBeInTheDocument();
  expect(preview.getByText('mom@example.com')).toBeInTheDocument();
  expect(preview.getByText('200 OXI')).toBeInTheDocument();
  expect(preview.getByLabelText('Invoice totals summary')).toHaveTextContent('E£500');
  expect(preview.getByLabelText('Invoice totals summary')).toHaveTextContent('E£300');
  expect(preview.getByLabelText('Invoice totals summary')).toHaveTextContent('E£200');

  // Switch to Paid only -> becomes Payment Receipt
  fireEvent.click(within(dialog.getByRole('group', { name: 'Filter invoice by status' })).getByRole('button', { name: 'Paid' }));
  expect(preview.getByText('Payment Receipt')).toBeInTheDocument();
  expect(preview.queryByText('Loan')).not.toBeInTheDocument();

  // Switch back to All, customize sender, custom hex color & template, check default logo + dd/mm/yy date, export PDF
  fireEvent.click(within(dialog.getByRole('group', { name: 'Filter invoice by status' })).getByRole('button', { name: 'All' }));
  fireEvent.change(dialog.getByPlaceholderText('Your name or studio'), { target: { value: 'Abdo Studio' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Custom accent color' }));
  fireEvent.change(dialog.getByRole('textbox', { name: 'Hex color' }), { target: { value: '2563EB' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Bold' }));
  expect(preview.getByRole('heading', { name: 'Abdo Studio' })).toBeInTheDocument();
  expect(document.querySelector('.invoice-print-host .inv-brand-logo')).toHaveAttribute('src', './workflowy-icon-192.png');
  expect(document.querySelector('.invoice-print-host .invoice-sheet')).toHaveAttribute('data-template', 'bold');
  expect(document.querySelector('.invoice-print-host .invoice-sheet')).toHaveAttribute('data-accent-color', '#2563eb');
  expect(preview.getAllByText('18/12/26').length).toBeGreaterThanOrEqual(2);
  expect(preview.getByText('10/12/26')).toBeInTheDocument();

  // Toggle custom switch for Brand logo off then back on
  const logoSwitch = dialog.getByRole('switch', { name: 'Brand logo' });
  expect(logoSwitch).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(logoSwitch);
  expect(logoSwitch).toHaveAttribute('aria-checked', 'false');
  expect(document.querySelector('.invoice-print-host .inv-brand-logo')).toBeNull();
  fireEvent.click(logoSwitch);
  expect(logoSwitch).toHaveAttribute('aria-checked', 'true');
  expect(document.querySelector('.invoice-print-host .inv-brand-logo')).toHaveAttribute('src', './workflowy-icon-192.png');

  expect(dialog.getByRole('button', { name: 'Save PNG' })).toBeEnabled();
  fireEvent.click(dialog.getByRole('button', { name: 'Save PDF' }));
  expect(printSpy).toHaveBeenCalledTimes(1);
  expect(document.title).toContain('Mom');
  expect(document.body.dataset.printingInvoice).toBe('true');
  fireEvent(window, new Event('afterprint'));
  expect(document.body.dataset.printingInvoice).toBeUndefined();
  expect(JSON.parse(localStorage.getItem('wizard-schedules-invoice-profile')!)).toMatchObject({
    senderName: 'Abdo Studio',
    accentColor: '#2563eb',
    template: 'bold',
    nextSequence: 2,
  });

  fireEvent.click(dialog.getByRole('button', { name: 'Close invoice' }));
  expect(screen.queryByRole('dialog', { name: 'Payment invoice' })).not.toBeInTheDocument();

  // Open single entry drawer, verify custom dd/mm/yy date picker + collapsible History, and launch focused invoice
  fireEvent.click(screen.getByRole('button', { name: 'Manage Loan' }));
  const dateInput = screen.getByRole('textbox', { name: 'Date' });
  expect(dateInput).toHaveAttribute('placeholder', 'dd/mm/yy');
  fireEvent.click(screen.getByRole('button', { name: 'Choose date' }));
  const calendar = within(screen.getByRole('dialog', { name: 'Date calendar' }));
  fireEvent.click(calendar.getByRole('button', { name: 'Today' }));
  expect(screen.queryByRole('dialog', { name: 'Date calendar' })).not.toBeInTheDocument();
  expect(screen.getByText('History · 1')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Export invoice PDF' }));
  const focused = within(screen.getByRole('dialog', { name: 'Payment invoice' }));
  expect(focused.getByText('Items (1/2)')).toBeInTheDocument();
  const focusedPreview = within(focused.getByLabelText('Invoice preview'));
  expect(focusedPreview.getAllByText('Loan').length).toBeGreaterThanOrEqual(2);
  expect(focusedPreview.getByText('#INV-2026-002')).toBeInTheDocument();
  expect(focusedPreview.queryByText('Settled Work')).not.toBeInTheDocument();
});
