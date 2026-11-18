import { useQueries } from "@tanstack/react-query";
import { useAuth } from "@/app/auth-provider";
import { apiRequest } from "@/lib/api/client";

export type ClassScopedStream = {
  id: string;
  name: string;
  classId: string;
  status: "ACTIVE" | "INACTIVE";
};

export type ClassScopedSubject = {
  id: string;
  classId: string;
  subjectId: string;
  status: "ACTIVE" | "INACTIVE";
};

type ClassListState<T> = {
  records: readonly T[];
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  retry: () => void;
};

export type ClassScopedConfiguration = {
  /** Streams and their request state for one requested class. */
  streamsFor: (classId: string) => ClassListState<ClassScopedStream>;
  /** Class-subject assignments and their request state for one requested class. */
  classSubjectsFor: (classId: string) => ClassListState<ClassScopedSubject>;
  /** A readable stream label; never `undefined` while loading or when the stream is missing. */
  streamLabel: (streamId: string) => string;
  /** The class-subject assignment, when its class was requested and has loaded. */
  classSubject: (classSubjectId: string) => ClassScopedSubject | undefined;
  /** True while any requested class's subject assignments are still loading. */
  subjectsPending: boolean;
};

const unique = (values: readonly string[]) => [...new Set(values.filter(Boolean))].sort();

const classConfigurationStaleTime = 5 * 60_000;

/**
 * Streams and class-subject assignments for specific classes, using the existing configuration
 * reads, which require a class (`GET /streams?classId=…` and `GET /class-subjects?classId=…`,
 * `academics.configuration.read`). Each class has its own cache entry, so components asking for
 * the same class share one request, lists for different classes are never mixed, and only the
 * classes passed in are requested. No status filter is sent, so labels still resolve for
 * inactive streams; callers offering choices filter to active records themselves.
 */
export function useClassScopedConfiguration(
  classIds: readonly string[],
  enabled: boolean,
): ClassScopedConfiguration {
  const { school } = useAuth();
  const schoolId = school?.id;
  const ids = unique(classIds);
  const canRequest = enabled && Boolean(schoolId);

  const classQuery = (path: "/streams" | "/class-subjects", classId: string) => {
    const search = new URLSearchParams({ classId, limit: "100", offset: "0" }).toString();
    return {
      queryKey: ["school-data", schoolId, path, `?${search}`],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        apiRequest<{ data: unknown[] }>(
          `/schools/${encodeURIComponent(schoolId ?? "")}${path}?${search}`,
          { signal },
        ),
      enabled: canRequest,
      // Class configuration changes rarely: a component that mounts later (such as the
      // new-register dialog) reuses the cached list instead of requesting it again. Explicit
      // invalidation, for example after creating a register, still refreshes it.
      staleTime: classConfigurationStaleTime,
    };
  };

  const streamLists = useQueries({ queries: ids.map((id) => classQuery("/streams", id)) });
  const subjectLists = useQueries({ queries: ids.map((id) => classQuery("/class-subjects", id)) });

  const stateFor = <T>(
    lists: typeof streamLists,
    classId: string,
    belongs: (record: unknown) => record is T,
  ): ClassListState<T> => {
    const index = ids.indexOf(classId);
    const query = index >= 0 ? lists[index] : undefined;
    return {
      records: (query?.data?.data ?? []).filter(belongs),
      isPending: Boolean(query && canRequest && query.isPending),
      isError: Boolean(query?.isError),
      error: query?.error ?? null,
      retry: () => void query?.refetch(),
    };
  };

  const isStreamOf =
    (classId: string) =>
    (record: unknown): record is ClassScopedStream =>
      typeof record === "object" &&
      record !== null &&
      typeof (record as ClassScopedStream).id === "string" &&
      typeof (record as ClassScopedStream).name === "string" &&
      (record as ClassScopedStream).classId === classId;
  const isSubjectOf =
    (classId: string) =>
    (record: unknown): record is ClassScopedSubject =>
      typeof record === "object" &&
      record !== null &&
      typeof (record as ClassScopedSubject).id === "string" &&
      typeof (record as ClassScopedSubject).subjectId === "string" &&
      (record as ClassScopedSubject).classId === classId;

  const streamNames = new Map<string, string>();
  const subjects = new Map<string, ClassScopedSubject>();
  ids.forEach((classId, index) => {
    for (const stream of (streamLists[index]?.data?.data ?? []).filter(isStreamOf(classId))) {
      streamNames.set(stream.id, stream.name);
    }
    for (const link of (subjectLists[index]?.data?.data ?? []).filter(isSubjectOf(classId))) {
      subjects.set(link.id, link);
    }
  });
  const streamsPending = canRequest && streamLists.some((query) => query.isPending);

  return {
    streamsFor: (classId) => stateFor(streamLists, classId, isStreamOf(classId)),
    classSubjectsFor: (classId) => stateFor(subjectLists, classId, isSubjectOf(classId)),
    streamLabel: (streamId) =>
      streamNames.get(streamId) ?? (streamsPending ? "loading stream" : "stream name unavailable"),
    classSubject: (classSubjectId) => subjects.get(classSubjectId),
    subjectsPending: canRequest && subjectLists.some((query) => query.isPending),
  };
}
