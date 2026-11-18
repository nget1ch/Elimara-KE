import { useQueries } from "@tanstack/react-query";
import { useAuth } from "@/app/auth-provider";
import type { Assessment } from "@/components/examinations/assessment-types";
import { apiRequest } from "@/lib/api/client";

type NamedRecord = { id: string; name: string };

export type ReferenceLabel = {
  /** The readable label to show; never a raw identifier, `undefined`, or `null`. */
  label: string;
  /** True only when the label is the record's real name. */
  resolved: boolean;
};

export type AssessmentReferenceNames = {
  classLabel: (classId: string) => ReferenceLabel;
  termLabel: (termId: string) => ReferenceLabel;
  streamLabel: (streamId: string | null) => ReferenceLabel;
};

export function isNamedRecord(value: unknown): value is NamedRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { id?: unknown }).id === "string" &&
    typeof (value as { name?: unknown }).name === "string" &&
    (value as { name: string }).name.trim().length > 0
  );
}

const unique = (values: readonly string[]) => [...new Set(values)].sort();

/**
 * One academic-year-scoped configuration list (`/classes` or `/terms`), with no status filter so
 * inactive records still resolve. Shared by the name lookup and the filter options, so both use
 * the same cache key and the list is requested once.
 */
export function academicYearListQuery(
  schoolId: string | undefined,
  path: "/classes" | "/terms",
  academicYearId: string,
  enabled: boolean,
) {
  const search = new URLSearchParams({ academicYearId, limit: "100", offset: "0" }).toString();
  return {
    queryKey: ["school-data", schoolId, path, `?${search}`],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiRequest<{ data: unknown[] }>(
        `/schools/${encodeURIComponent(schoolId ?? "")}${path}?${search}`,
        { signal },
      ),
    enabled: enabled && Boolean(schoolId),
  };
}

/**
 * Resolves the class, term, and stream names referenced by loaded assessments, using the existing
 * academic configuration reads (`academics.configuration.read`):
 * - classes and terms with one list request per referenced academic year
 *   (`GET /classes?academicYearId=…` and `GET /terms?academicYearId=…`, no status filter, so
 *   inactive records still resolve); and
 * - streams with `GET /streams/{id}` for each referenced stream only.
 *
 * Without the permission no request is made, and every label is a numbered placeholder such as
 * "Class 1 (name unavailable)", which stays distinguishable without exposing an identifier.
 */
export function useAssessmentReferenceNames(
  assessments: readonly Assessment[],
  enabled: boolean,
): AssessmentReferenceNames {
  const { school } = useAuth();
  const schoolId = school?.id;
  const canRequest = enabled && Boolean(schoolId);
  const yearIds = unique(assessments.map((assessment) => assessment.academicYearId));
  const classIds = unique(assessments.map((assessment) => assessment.classId));
  const termIds = unique(assessments.map((assessment) => assessment.termId));
  const streamIds = unique(
    assessments.flatMap((assessment) => (assessment.streamId ? [assessment.streamId] : [])),
  );

  const classLists = useQueries({
    queries: yearIds.map((yearId) =>
      academicYearListQuery(schoolId, "/classes", yearId, canRequest),
    ),
  });
  const termLists = useQueries({
    queries: yearIds.map((yearId) => academicYearListQuery(schoolId, "/terms", yearId, canRequest)),
  });
  const streamDetails = useQueries({
    queries: streamIds.map((streamId) => {
      const path = `/streams/${encodeURIComponent(streamId)}`;
      return {
        queryKey: ["school-data", schoolId, path, ""],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          apiRequest<{ data: unknown }>(`/schools/${encodeURIComponent(schoolId ?? "")}${path}`, {
            signal,
          }),
        enabled: canRequest,
      };
    }),
  });

  const namesFrom = (records: unknown[]) =>
    new Map(records.filter(isNamedRecord).map((record) => [record.id, record.name.trim()]));
  const classNames = namesFrom(classLists.flatMap((query) => query.data?.data ?? []));
  const termNames = namesFrom(termLists.flatMap((query) => query.data?.data ?? []));
  const streamNames = namesFrom(streamDetails.map((query) => query.data?.data));

  const pending = (queries: readonly { isPending: boolean }[]) =>
    canRequest && queries.some((query) => query.isPending);
  const classesPending = pending(classLists);
  const termsPending = pending(termLists);
  const streamsPending = pending(streamDetails);

  const numbered = (
    kind: string,
    ids: readonly string[],
    id: string,
    names: Map<string, string>,
    isPending: boolean,
  ): ReferenceLabel => {
    const name = names.get(id);
    if (name) return { label: name, resolved: true };
    const position = ids.indexOf(id) + 1;
    const prefix = position > 0 ? `${kind} ${position}` : kind;
    return {
      label: `${prefix} (${isPending ? "loading name" : "name unavailable"})`,
      resolved: false,
    };
  };

  return {
    classLabel: (classId) => numbered("Class", classIds, classId, classNames, classesPending),
    termLabel: (termId) => numbered("Term", termIds, termId, termNames, termsPending),
    streamLabel: (streamId) =>
      streamId
        ? numbered("Stream", streamIds, streamId, streamNames, streamsPending)
        : { label: "No stream specified", resolved: false },
  };
}
