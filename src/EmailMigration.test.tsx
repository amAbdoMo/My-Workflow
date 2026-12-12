import { fireEvent, render, screen } from "@testing-library/react";
import EmailMigration from "./EmailMigration";

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const configure = (provider: string, user: string) => {
  fill("Mail provider", provider);
  fill("Email or username", user);
  fill("Mailbox password", "sample-password");
};

beforeEach(() => {
  vi.stubGlobal("wizardImap", {
    testConnection: vi.fn(async () => ({ folders: 8 })),
    startMigration: vi.fn(async () => ({ ok: true })),
    listBackups: vi.fn(async () => [{ id: "one", createdAt: "2026-01-02", total: 11, accounts: ["z", "a"] }]),
    importBackup: vi.fn(async () => ({ ok: true, total: 11 })),
    onProgress: vi.fn(() => vi.fn()),
  });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  render(<div className="app"><EmailMigration active /></div>);
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

test("validates each step, resets stale test results and submits only after review", async () => {
  click("Continue");
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a mail provider");
  configure("Hostinger", "first");
  click("Test connection");
  expect(await screen.findByText(/8 folders/)).toBeInTheDocument();
  fill("Mailbox password", "changed");
  expect(screen.queryByText(/8 folders/)).not.toBeInTheDocument();
  click("Continue");
  configure("Hostinger", "first");
  click("Review");
  expect(screen.getByRole("alert")).toHaveTextContent("itself");
  fill("Email or username", "second");
  click("Review");
  expect(window.wizardImap.startMigration).not.toHaveBeenCalled();
  fill("From", "2026-04-20");
  fill("Through", "2026-04-09");
  click("Start migration");
  expect(window.wizardImap.startMigration).not.toHaveBeenCalled();
  fill("Through", "2026-04-30");
  click("Start migration");
  expect(await screen.findByText("Migration complete")).toBeInTheDocument();
  expect(window.wizardImap.startMigration).toHaveBeenCalledWith({
    dateFrom: "20/04/2026", dateTo: "30/04/2026",
    pairs: [{ source: expect.objectContaining({ user: "first", pass: "changed" }),
      target: expect.objectContaining({ user: "second" }) }],
  });
});

test("restores only to the reviewed destinations in backup order", async () => {
  click("Restore");
  fireEvent.click(await screen.findByRole("combobox", { name: "Server backup" }));
  fireEvent.click(screen.getByRole("option", { name: /11 messages/ }));
  click("Continue");
  expect(screen.getByText("From z")).toBeInTheDocument();
  expect(screen.getByText("From a")).toBeInTheDocument();
  fill("Mail provider", "Gmail");
  for (const [i, name] of ["z-new", "a-new"].entries()) {
    fireEvent.change(screen.getAllByLabelText("Email or username")[i], { target: { value: name } });
    fireEvent.change(screen.getAllByLabelText("Mailbox password")[i], { target: { value: "sample" } });
  }
  click("Review");
  click("Restore backup");
  expect(await screen.findByText("Restore complete")).toBeInTheDocument();
  expect(window.wizardImap.importBackup).toHaveBeenCalledWith({
    backupId: "one", pairs: ["z-new", "a-new"].map(user => ({ target: expect.objectContaining({ user }) })),
  });
});
