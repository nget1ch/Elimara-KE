import type { ReactNode } from "react";
import { RequestError } from "@/components/api/request-state";
import { Button } from "@/components/ui/button";
import { ApiClientError, apiRequest } from "@/lib/api/client";

/**
 * Shared read helpers for the Deputy Headteacher follow-up sections.
 *
 * Reads only: every list is bounded by a caller-supplied cap and reports `partial` when rows were
 * left unread, so a view can say its figures are incomplete instead of presenting them as whole.
 */

export const pageSize = 100;
const concurrency = 4;

type Page = { data: unknown[]; total: number };

export async function fetchPage(
  schoolId: string,
  path: string,
  params: Record<string, string>,
  offset: number,
  signal: AbortSignal,
): Promise<Page> {
  const search = new URLSearchParams({
    ...params,
    limit: String(pageSize),
    offset: String(offset),
  });
  const body = await apiRequest<{ data?: unknown; meta?: { total?: unknown } }>(
    `/schools/${encodeURIComponent(schoolId)}${path}?${search.toString()}`,
    { signal },
  );
  if (!Array.isArray(body.data) || !isCount(body.meta?.total)) throw new MalformedResponseError();
  return { data: body.data, total: body.meta.total };
}

/** Reads a paged list up to `cap` rows. `partial` is true when rows were left unread. */
export async function fetchAll(
  schoolId: string,
  path: string,
  params: Record<string, string>,
  cap: number,
  signal: AbortSignal,
): Promise<{ items: unknown[]; partial: boolean }> {
  const items: unknown[] = [];
  let total = 0;
  for (let offset = 0; offset < cap; offset += pageSize) {
    const page = await fetchPage(schoolId, path, params, offset, signal);
    total = page.total;
    items.push(...page.data);
    if (page.data.length < pageSize || items.length >= total) break;
  }
  return { items, partial: items.length < total };
}

export async function fetchUnpaged(schoolId: string, path: string, signal: AbortSignal) {
  const body = await apiRequest<{ data?: unknown }>(
    `/schools/${encodeURIComponent(schoolId)}${path}`,
    { signal },
  );
  if (!Array.isArray(body.data)) throw new MalformedResponseError();
  return body.data;
}

/** Runs tasks with bounded parallelism, preserving order. */
export async function inPool<T, R>(
  items: readonly T[],
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}

export class MalformedResponseError extends Error {
  constructor() {
    super("The server returned data in an unexpected format.");
  }
}

export const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

export function localDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

export function PartialNotice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm" role="status">
      {children}
    </p>
  );
}

export function QueryFailure({
  error,
  label,
  onRetry,
}: {
  error: Error | null;
  label: string;
  onRetry: () => void;
}) {
  if (error instanceof ApiClientError && error.status === 403) {
    return <Notice>The server did not authorize this information for this workspace.</Notice>;
  }
  return (
    <div className="space-y-2" role="alert">
      <RequestError error={error} />
      <Button onClick={onRetry} size="sm" type="button" variant="outline">
        {label}
      </Button>
    </div>
  );
}
