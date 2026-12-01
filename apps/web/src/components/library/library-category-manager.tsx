import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Plus } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import { LibraryConfirmDialog } from "@/components/library/library-confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { useSchoolList } from "@/lib/api/school-data";

export type LibraryCategory = {
  id: string;
  name: string;
  archivedAt: string | null;
};

const categoriesPath = "/library/categories";

function categoryError(error: unknown, fallback: string) {
  if (!(error instanceof ApiClientError)) {
    return error instanceof Error ? error.message : fallback;
  }
  if (error.status === 403) return "The server denied this category action.";
  switch (error.code) {
    case "DUPLICATE":
      return "A category with this name already exists in this school.";
    case "RECORD_NOT_FOUND":
      return "This category is no longer active. Refresh the list to see its current state.";
    default:
      return error.message || fallback;
  }
}

/** Create and archive Library categories with the existing category endpoints. */
export function LibraryCategoryManagerDialog({
  canReadCatalog,
  onClose,
}: {
  canReadCatalog: boolean;
  onClose(): void;
}) {
  const { school } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<LibraryCategory | null>(null);
  const [archiveError, setArchiveError] = useState("");
  const createLock = useRef(false);

  const categoriesQuery = useSchoolList<LibraryCategory>(
    categoriesPath,
    { limit: 100, offset: 0, includeArchived: "true" },
    { enabled: canReadCatalog },
  );
  const categories = categoriesQuery.data?.data ?? [];

  async function refreshCatalog() {
    if (!school?.id) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["school-data", school.id, categoriesPath] }),
      queryClient.invalidateQueries({
        queryKey: ["school-data", school.id, "/library/catalog/items"],
      }),
    ]);
  }

  const createMutation = useMutation({
    mutationFn: async (categoryName: string) => {
      if (!school?.id) throw new Error("Select a school before creating a category.");
      const response = await apiRequest<{ data: LibraryCategory }>(
        `/schools/${encodeURIComponent(school.id)}${categoriesPath}`,
        { method: "POST", body: { name: categoryName } },
      );
      return response.data;
    },
    onSuccess: async (category) => {
      setName("");
      setFormError("");
      setNotice(`Created category “${category.name}”.`);
      await refreshCatalog();
    },
    onError: (error) => setFormError(categoryError(error, "The category could not be created.")),
    onSettled: () => {
      createLock.current = false;
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async (category: LibraryCategory) => {
      if (!school?.id) throw new Error("Select a school before archiving a category.");
      await apiRequest<void>(
        `/schools/${encodeURIComponent(school.id)}${categoriesPath}/${encodeURIComponent(category.id)}/archive`,
        { method: "POST" },
      );
      return category;
    },
    onSuccess: async (category) => {
      setArchiveTarget(null);
      setArchiveError("");
      setNotice(`Archived category “${category.name}”.`);
      await refreshCatalog();
    },
    onError: (error) =>
      setArchiveError(categoryError(error, "The category could not be archived.")),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setFormError("");
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 100) {
      setFormError("Category name is required and must be 100 characters or fewer.");
      return;
    }
    if (createLock.current || createMutation.isPending) return;
    createLock.current = true;
    createMutation.mutate(trimmed);
  }

  return (
    <>
      <Dialog onOpenChange={(open) => !open && !createMutation.isPending && onClose()} open>
        <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Book categories</DialogTitle>
            <DialogDescription>
              Create categories for cataloguing books. Archiving keeps a category's history; books
              already assigned to it keep their category.
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={submit}>
            <label className="flex-1 space-y-1.5 text-sm">
              <span className="text-xs font-medium text-muted-foreground">New category name</span>
              <input
                className="h-10 w-full rounded-md border border-input bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
            </label>
            <Button disabled={createMutation.isPending} size="sm" type="submit">
              <Plus aria-hidden="true" />
              {createMutation.isPending ? "Creating..." : "Create category"}
            </Button>
          </form>
          {formError && (
            <p
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {formError}
            </p>
          )}
          {notice && (
            <p
              className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm"
              role="status"
            >
              {notice}
            </p>
          )}
          {!canReadCatalog ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              Listing categories requires catalog reading permission.
            </p>
          ) : categoriesQuery.isPending ? (
            <LoadingState className="min-h-24" message="Loading categories..." />
          ) : categoriesQuery.isError ? (
            categoriesQuery.error instanceof ApiClientError &&
            categoriesQuery.error.status === 403 ? (
              <UnauthorizedState
                description="The server denied access to Library categories in the current school context."
                title="Category access denied"
              />
            ) : (
              <ErrorState onRetry={() => void categoriesQuery.refetch()} />
            )
          ) : categories.length === 0 ? (
            <EmptyState
              className="min-h-24 justify-center"
              description="Create the first category to organise the catalog."
              title="No categories yet"
            />
          ) : (
            <DashboardDataTable
              caption="Library categories"
              headers={["Category", "Status", "Actions"]}
            >
              {categories.map((category) => (
                <tr className="border-t align-middle" key={category.id}>
                  <th className="px-4 py-3 text-left font-medium" scope="row">
                    {category.name}
                  </th>
                  <td className="px-4 py-3">
                    <Badge variant={category.archivedAt ? "outline" : "secondary"}>
                      {category.archivedAt ? "Archived" : "Active"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    {!category.archivedAt && (
                      <Button
                        aria-label={`Archive category ${category.name}`}
                        onClick={() => {
                          setNotice("");
                          setArchiveError("");
                          setArchiveTarget(category);
                        }}
                        size="sm"
                        variant="outline"
                      >
                        <Archive aria-hidden="true" />
                        Archive
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </DashboardDataTable>
          )}
          {categoriesQuery.data && categoriesQuery.data.meta.total > categories.length && (
            <p className="text-xs text-muted-foreground">
              Showing the first {categories.length} of {categoriesQuery.data.meta.total} categories.
            </p>
          )}
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {archiveTarget && (
        <LibraryConfirmDialog
          confirmLabel="Archive category"
          description={`Archive “${archiveTarget.name}”? It will no longer be offered for new or edited books. This cannot be undone from the portal.`}
          error={archiveError}
          onClose={() => setArchiveTarget(null)}
          onConfirm={() => archiveMutation.mutate(archiveTarget)}
          pending={archiveMutation.isPending}
          pendingLabel="Archiving..."
          title="Archive category"
        />
      )}
    </>
  );
}
