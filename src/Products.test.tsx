import { fireEvent, render, screen } from "@testing-library/react";
import Products from "./Products";
import { PRODUCTS_KEY, readProducts, safeLink } from "./productModel";

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const selectTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
function choose(name: string, value: string) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  fireEvent.click(screen.getByRole("option", { name: value }));
}
beforeEach(() => { localStorage.clear(); HTMLElement.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView"); });

test("a free and paid product can share a version number but never duplicate the same edition", () => {
  render(<div className="app"><Products /></div>);
  click("Add product");
  fill("Product name", "Sample");
  choose("Editions", "Free + Pro");
  fill("Repository", "github.com/example/sample");
  click("Save product");
  expect(screen.getByRole("link", { name: "Repository" })).toHaveAttribute("href", "https://github.com/example/sample");
  for (const edition of ["Free", "Pro"]) {
    click("Add version");
    choose("Edition", edition);
    fill("Version", "v1.0");
    fill("Changelog", "Added " + edition);
    click("Publish release");
  }
  click("Add version");
  fill("Version", "1.0");
  click("Publish release");
  expect(screen.getByRole("alert")).toHaveTextContent("already has that version");
  fill("Version", "1.1");
  click("Save draft");
  expect(screen.getByText("Free v1.0")).toBeInTheDocument();
  expect(screen.getByText("Pro v1.0")).toBeInTheDocument();
  expect(readProducts()?.[0].releases.map(r => r.notes)).toEqual(["", "Added Pro", "Added Free"]);
  selectTab("Settings");
  click("Archive product");
  choose("Product filter", "Archived");
  selectTab("Settings");
  click("Restore product");
  expect(readProducts()?.[0].archived).toBe(false);
  selectTab("Settings");
  click("Edit product");
  const [product] = readProducts()!;
  localStorage.setItem(PRODUCTS_KEY, JSON.stringify([{ ...product, name: "Changed on mobile" }]));
  click("Save changes");
  expect(screen.getByRole("alert")).toHaveTextContent("changed elsewhere");
  expect(readProducts()?.[0].name).toBe("Changed on mobile");
});

test("malformed product data stays untouched and unsafe links are rejected", () => {
  localStorage.setItem(PRODUCTS_KEY, "[{}]");
  render(<Products/>);
  expect(screen.getByRole("alert")).toHaveTextContent("Unable to read");
  expect(localStorage.getItem(PRODUCTS_KEY)).toEqual("[{}]");
  for (const url of ["file:///demo", "javascript:alert(1)", "https://example:password@example.com"]) {
    expect(safeLink(url)).toBe("");
  }
});

test("product tabs support keyboard navigation and isolate integration instructions", () => {
  render(<div className="app"><Products /></div>);
  click("Add product");
  fill("Product name", "Example");
  click("Save product");
  const releases = screen.getByRole("tab", { name: "Releases" });
  expect(releases).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByText("Connect WordPress or another app")).toBeNull();
  fireEvent.keyDown(releases, { key: "ArrowLeft" });
  expect(screen.getByRole("tab", { name: "Settings" })).toHaveFocus();
  expect(screen.getByText("Connect WordPress or another app")).toBeInTheDocument();
  selectTab("Licenses");
  expect(screen.getByText("Free edition")).toBeInTheDocument();
  selectTab("Releases");
  click("Add version");
  fill("Version", "1.1");
  click("Save draft");
  expect(readProducts()?.[0].releases[0].draft).toBe(true);
  click("Edit draft");
  click("Publish release");
  expect(readProducts()?.[0].releases[0].draft).toBe(false);
});
