import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, noContentResponse } from "@/test-utils/mock-response";
import { LibraryCatalogWorkspace } from "./library-catalog-workspace";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({ school: { id: "school-1", name: "Authorized School" } })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
type Handler = (url: string, init?: RequestInit) => Response | undefined;
let overrides: Handler[] = [];

const activeItem = {
  id: "item-1",
  title: "Reference book",
  author: "School Library",
  isbn: null,
  categoryId: "category-1",
  archivedAt: null,
};
const archivedItem = {
  id: "item-2",
  title: "Retired atlas",
  author: null,
  isbn: null,
  categoryId: null,
  archivedAt: "2026-10-01T00:00:00.000Z",
};

function defaultResponse(url: string): Response {
  if (url.includes("/library/categories?")) {
    return jsonResponse(200, {
      data: [
        { id: "category-1", name: "Reference", archivedAt: null },
        { id: "category-2", name: "Old maps", archivedAt: "2026-09-01T00:00:00.000Z" },
      ],
      meta: { limit: 100, offset: 0, total: 2 },
    });
  }
  if (url.includes("/library/catalog/items/item-1/copies?")) {
    return jsonResponse(200, {
      data: [
        {
          id: "copy-active",
          itemId: "item-1",
          archivedAt: null,
          createdAt: "2026-10-20T10:00:00.000Z",
          updatedAt: "2026-10-20T10:00:00.000Z",
        },
        {
          id: "copy-archived",
          itemId: "item-1",
          archivedAt: "2026-10-22T10:00:00.000Z",
          createdAt: "2026-10-20T10:00:00.000Z",
          updatedAt: "2026-10-22T10:00:00.000Z",
        },
      ],
      meta: { limit: 25, offset: 0, total: 2 },
    });
  }
  if (url.includes("/library/catalog/items?")) {
    return jsonResponse(200, {
      data: [activeItem, archivedItem],
      meta: { limit: 25, offset: 0, total: 2 },
    });
  }
  return jsonResponse(404, { error: { code: "UNEXPECTED", message: `Unexpected ${url}` } });
}

function renderWorkspace(props = { canReadCatalog: true, canManageCatalog: true }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LibraryCatalogWorkspace {...props} />
    </QueryClientProvider>,
  );
}

function requests(method: string, fragment: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && String(input).includes(fragment),
  );
}

beforeEach(() => {
  overrides = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const url = String(input);
    for (const handler of overrides) {
      const response = handler(url, init);
      if (response) return Promise.resolve(response);
    }
    return Promise.resolve(defaultResponse(url));
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Library catalogue management", () => {
  it("hides every management action without catalog.manage", async () => {
    renderWorkspace({ canReadCatalog: true, canManageCatalog: false });
    expect(await screen.findByText("Reference book")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Manage categories" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Archive Reference book" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View copies for Reference book" }));
    expect(await screen.findByText("copy-active")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Archive copy copy-active" })).toBeNull();
  });

  it("creates a category and refreshes the list", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/categories")
        ? jsonResponse(201, { data: { id: "category-3", name: "Science", archivedAt: null } })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "Manage categories" }));
    const dialog = await screen.findByRole("dialog", { name: "Book categories" });
    expect(await within(dialog).findByText("Old maps")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("New category name"), {
      target: { value: "  Science  " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create category" }));

    expect(await within(dialog).findByText("Created category “Science”.")).toBeTruthy();
    const [call] = requests("POST", "/library/categories");
    expect(String(call?.[0])).toBe("/api/v1/schools/school-1/library/categories");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ name: "Science" });
    await waitFor(() => expect(requests("GET", "/library/categories?").length).toBeGreaterThan(1));
  });

  it("validates the category name before sending a request", async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "Manage categories" }));
    const dialog = await screen.findByRole("dialog", { name: "Book categories" });
    fireEvent.change(within(dialog).getByLabelText("New category name"), {
      target: { value: "   " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create category" }));
    expect(
      await within(dialog).findByText(
        "Category name is required and must be 100 characters or fewer.",
      ),
    ).toBeTruthy();
    expect(requests("POST", "/library/categories")).toHaveLength(0);
  });

  it("explains a duplicate category name returned by the server", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/categories")
        ? jsonResponse(409, { error: { code: "DUPLICATE", message: "duplicate" } })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "Manage categories" }));
    const dialog = await screen.findByRole("dialog", { name: "Book categories" });
    fireEvent.change(within(dialog).getByLabelText("New category name"), {
      target: { value: "Reference" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create category" }));
    expect(
      await within(dialog).findByText("A category with this name already exists in this school."),
    ).toBeTruthy();
  });

  it("archives an active category only after confirmation", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/categories/category-1/archive")
        ? noContentResponse()
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "Manage categories" }));
    const dialog = await screen.findByRole("dialog", { name: "Book categories" });
    expect(within(dialog).queryByRole("button", { name: "Archive category Old maps" })).toBeNull();
    fireEvent.click(
      await within(dialog).findByRole("button", { name: "Archive category Reference" }),
    );
    const confirm = await screen.findByRole("dialog", { name: "Archive category" });
    expect(requests("POST", "/archive")).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Archive category" }));

    expect(await within(dialog).findByText("Archived category “Reference”.")).toBeTruthy();
    expect(requests("POST", "/library/categories/category-1/archive")).toHaveLength(1);
  });

  it("archives a book after confirmation and refreshes the catalog", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/catalog/items/item-1/archive")
        ? noContentResponse()
        : undefined,
    );
    renderWorkspace();
    expect(await screen.findByText("Reference book")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Archive Retired atlas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Archive Reference book" }));
    const confirm = await screen.findByRole("dialog", { name: "Archive book" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Keep record" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Archive book" })).toBeNull());
    expect(requests("POST", "/archive")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Archive Reference book" }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Archive book" })).getByRole("button", {
        name: "Archive book",
      }),
    );
    expect(
      await screen.findByText("Archived “Reference book” and its active copies."),
    ).toBeTruthy();
    expect(requests("POST", "/library/catalog/items/item-1/archive")).toHaveLength(1);
    await waitFor(() =>
      expect(requests("GET", "/library/catalog/items?").length).toBeGreaterThan(1),
    );
  });

  it("keeps the confirmation open and explains active circulation conflicts", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/catalog/items/item-1/archive")
        ? jsonResponse(409, {
            error: { code: "ITEM_HAS_ACTIVE_CIRCULATION", message: "active circulation" },
          })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "Archive Reference book" }));
    const confirm = await screen.findByRole("dialog", { name: "Archive book" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Archive book" }));
    expect(
      await within(confirm).findByText(
        "This book has an active loan or reservation. Return the loan or cancel the reservation before archiving.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Archive book" })).toBeTruthy();
  });

  it("archives an active physical copy after confirmation", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" &&
      url.endsWith("/library/catalog/items/item-1/copies/copy-active/archive")
        ? noContentResponse()
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "View copies for Reference book" }));
    const inventory = await screen.findByRole("dialog", { name: "Physical copies" });
    expect(await within(inventory).findByText("copy-active")).toBeTruthy();
    expect(
      within(inventory).queryByRole("button", { name: "Archive copy copy-archived" }),
    ).toBeNull();
    fireEvent.click(within(inventory).getByRole("button", { name: "Archive copy copy-active" }));
    const confirm = await screen.findByRole("dialog", { name: "Archive physical copy" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Archive copy" }));

    expect(await within(inventory).findByText("Archived physical copy copy-active.")).toBeTruthy();
    expect(
      requests("POST", "/library/catalog/items/item-1/copies/copy-active/archive"),
    ).toHaveLength(1);
  });

  it("does not offer copy archiving for an archived book", async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "View copies for Retired atlas" }));
    const inventory = await screen.findByRole("dialog", { name: "Physical copies" });
    expect(within(inventory).queryByRole("button", { name: /Archive copy/ })).toBeNull();
  });
});
