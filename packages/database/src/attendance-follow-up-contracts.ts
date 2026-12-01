/**
 * TD-9 Stage 3a: school-configurable repeated-absence follow-up (system-owner decision,
 * 2026-11-19). A student is listed when they are marked ABSENT on student daily registers on at
 * least `absentDaysThreshold` distinct school days among the school's most recent
 * `windowSchoolDays` school days. It is an attendance follow-up list, not a welfare or
 * disciplinary finding, and it never exposes absence reasons.
 */

/** The approved default when a school has not saved its own setting. */
export const DEFAULT_ATTENDANCE_FOLLOW_UP = {
  absentDaysThreshold: 3,
  windowSchoolDays: 20,
} as const;

/** Bounds enforced by the API and by CHECK constraints in the database. */
export const ATTENDANCE_FOLLOW_UP_LIMITS = {
  minWindow: 5,
  maxWindow: 60,
  minThreshold: 1,
} as const;

export type AttendanceFollowUpSetting = {
  absentDaysThreshold: number;
  windowSchoolDays: number;
  /** True when no school-specific setting is saved and the approved default applies. */
  isDefault: boolean;
  updatedAt: Date | null;
};

export type RepeatedAbsenceRow = {
  /** Minimum identification for follow-up: no date of birth, guardians or reasons. */
  student: { id: string; admissionNumber: string; givenName: string; familyName: string };
  classId: string | null;
  className: string | null;
  branchId: string | null;
  absentDays: number;
  /** The school days (`YYYY-MM-DD`) on which the student was marked absent, oldest first. */
  absentDates: string[];
};

export type RepeatedAbsenceReport = {
  setting: AttendanceFollowUpSetting;
  window: {
    /** First and last school day in the window, or null when no school day was found. */
    from: string | null;
    to: string | null;
    schoolDays: number;
    /** False when fewer school days exist than the configured window (for example, early in a year). */
    complete: boolean;
  };
  items: RepeatedAbsenceRow[];
  total: number;
};

export type RepeatedAbsenceQuery = {
  asOf: string;
  classId?: string;
  /** Restricts the list to students whose current placement is in this branch. */
  branchId?: string;
  limit: number;
  offset: number;
};

export type AttendanceFollowUpStoreErrorCode = "SCHOOL_NOT_FOUND" | "INVALID_SETTING";

export class AttendanceFollowUpStoreError extends Error {
  constructor(
    readonly code: AttendanceFollowUpStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AttendanceFollowUpStoreError";
  }
}

export interface AttendanceFollowUpStore {
  getSetting(schoolId: string): Promise<AttendanceFollowUpSetting>;
  saveSetting(input: {
    schoolId: string;
    actorUserId: string;
    requestId: string;
    absentDaysThreshold: number;
    windowSchoolDays: number;
  }): Promise<AttendanceFollowUpSetting>;
  repeatedAbsence(schoolId: string, query: RepeatedAbsenceQuery): Promise<RepeatedAbsenceReport>;
}
