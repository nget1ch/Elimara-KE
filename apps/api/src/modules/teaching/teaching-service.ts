import type { TeachingStore } from "./teaching-store.js";

export type TeacherClass = {
  id: string;
  name: string;
  academicYearId: string;
  academicYearName: string;
  classCode: string;
  studentCount: number;
  subjects: { id: string; name: string }[];
};

export type TeacherStudent = {
  id: string;
  admissionNumber: string;
  givenName: string;
  familyName: string;
  status: string;
  classId: string;
  className: string;
};

export type TeacherTimetableLesson = {
  id: string;
  weekday: string;
  startsAt: string;
  endsAt: string;
  className: string;
  subjectName: string;
  streamName?: string | null;
  roomName?: string | null;
};

export type TeacherAttendanceRegister = {
  id: string;
  classId: string;
  className: string;
  date: string;
  status: "OPEN" | "FINALIZED";
};

export type TeacherAssessment = {
  id: string;
  title: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  status: string;
};

export class TeachingService {
  constructor(private readonly store: TeachingStore) {}

  /**
   * Get all classes assigned to a teacher in a school.
   */
  async getTeacherClasses(schoolId: string, teacherId: string): Promise<TeacherClass[]> {
    return this.store.getTeacherClasses(schoolId, teacherId);
  }

  /**
   * Get all students in classes taught by a teacher.
   */
  async getTeacherStudents(schoolId: string, teacherId: string): Promise<TeacherStudent[]> {
    return this.store.getTeacherStudents(schoolId, teacherId);
  }

  /**
   * Get timetable lessons scheduled for the teacher.
   */
  async getTeacherTimetable(schoolId: string, teacherId: string): Promise<TeacherTimetableLesson[]> {
    return this.store.getTeacherTimetable(schoolId, teacherId);
  }

  /**
   * Get attendance registers for classes taught by the teacher.
   */
  async getTeacherAttendance(schoolId: string, teacherId: string): Promise<TeacherAttendanceRegister[]> {
    return this.store.getTeacherAttendance(schoolId, teacherId);
  }

  /**
   * Get assessments for classes taught by the teacher.
   */
  async getTeacherAssessments(schoolId: string, teacherId: string): Promise<TeacherAssessment[]> {
    return this.store.getTeacherAssessments(schoolId, teacherId);
  }
}
