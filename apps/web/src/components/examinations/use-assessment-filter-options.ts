import { useQueries } from "@tanstack/react-query";
import { useAuth } from "@/app/auth-provider";
import {
  academicYearListQuery,
  isNamedRecord,
} from "@/components/examinations/use-assessment-reference-names";
import { useSchoolList } from "@/lib/api/school-data";

export type FilterOption = { id: string; label: string };

export type AssessmentFilterOptions = {
  /** False when the user cannot read academic configuration; options then come from the page. */
  available: boolean;
  classes: readonly FilterOption[];
  terms: readonly FilterOption[];
  isPending: boolean;
  isError: boolean;
  retry: () => void;
};

/**
 * Class and term options for the server-side assessment filters, independent of the assessments
 * currently loaded, so filtering never narrows its own choices.
 *
 * Uses existing academic configuration reads (`academics.configuration.read`): all academic years
 * (`GET /academic-years?limit=100&offset=0`, no status filter), then each year's classes and terms
 * through the same per-year list queries as the assessment name lookup. When more than one year
 * exists, each label names its year.
 */
export function useAssessmentFilterOptions(enabled: boolean): AssessmentFilterOptions {
  const { school } = useAuth();
  const schoolId = school?.id;
  const years = useSchoolList<unknown>("/academic-years", { limit: 100, offset: 0 }, { enabled });
  const yearRecords = (years.data?.data ?? []).filter(isNamedRecord);
  const yearNames = new Map(yearRecords.map((year) => [year.id, year.name.trim()]));
  const yearIds = yearRecords.map((year) => year.id);
  const classLists = useQueries({
    queries: yearIds.map((yearId) => academicYearListQuery(schoolId, "/classes", yearId, enabled)),
  });
  const termLists = useQueries({
    queries: yearIds.map((yearId) => academicYearListQuery(schoolId, "/terms", yearId, enabled)),
  });

  const showYear = yearIds.length > 1;
  const optionsFrom = (lists: readonly { data?: { data: unknown[] } }[]) =>
    lists
      .flatMap((list, index) =>
        (list.data?.data ?? []).filter(isNamedRecord).map((record) => {
          const yearName = yearNames.get(yearIds[index] ?? "");
          return {
            id: record.id,
            label:
              showYear && yearName ? `${record.name.trim()} · ${yearName}` : record.name.trim(),
          };
        }),
      )
      .sort((left, right) => left.label.localeCompare(right.label));

  const lists = [...classLists, ...termLists];
  return {
    available: enabled,
    classes: optionsFrom(classLists),
    terms: optionsFrom(termLists),
    isPending: enabled && (years.isPending || lists.some((list) => list.isPending)),
    isError: enabled && (years.isError || lists.some((list) => list.isError)),
    retry: () => {
      if (years.isError) void years.refetch();
      for (const list of lists) if (list.isError) void list.refetch();
    },
  };
}
