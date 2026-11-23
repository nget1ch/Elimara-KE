import type { TeachingStore } from "../teaching-store.js";
import type {
  TeacherAssessment,
  TeacherAttendanceRegister,
  TeacherClass,
  TeacherStudent,
  TeacherTimetableLesson,
} from "../teaching-service.js";

/**
 * In-memory fake implementation of TeachingStore for testing.
 */
export class FakeTeachingStore implements TeachingStore {
  private teacherClasses: Map<string, TeacherClass[]> = new Map();
  private teacherStudents: Map<string, TeacherStudent[]> = new Map();
  private teacherTimetables: Map<string, TeacherTimetableLesson[]> = new Map();
  private teacherAttendance: Map<string, TeacherAttendanceRegister[]> = new Map();
  private teacherAssessments: Map<string, TeacherAssessment[]> = new Map();

  setTeacherClasses(schoolId: string, teacherId: string, classes: TeacherClass[]): void {
    const key = `${schoolId}:${teacherId}`;
    this.teacherClasses.set(key, classes);
  }

  async getTeacherClasses(schoolId: string, teacherId: string): Promise<TeacherClass[]> {
    const key = `${schoolId}:${teacherId}`;
    return this.teacherClasses.get(key) ?? [];
  }

  setTeacherStudents(schoolId: string, teacherId: string, students: TeacherStudent[]): void {
    const key = `${schoolId}:${teacherId}`;
    this.teacherStudents.set(key, students);
  }

  async getTeacherStudents(schoolId: string, teacherId: string): Promise<TeacherStudent[]> {
    const key = `${schoolId}:${teacherId}`;
    return this.teacherStudents.get(key) ?? [];
  }

  setTeacherTimetable(schoolId: string, teacherId: string, lessons: TeacherTimetableLesson[]): void {
    const key = `${schoolId}:${teacherId}`;
    this.teacherTimetables.set(key, lessons);
  }

  async getTeacherTimetable(schoolId: string, teacherId: string): Promise<TeacherTimetableLesson[]> {
    const key = `${schoolId}:${teacherId}`;
    return this.teacherTimetables.get(key) ?? [];
  }

  setTeacherAttendance(
    schoolId: string,
    teacherId: string,
    registers: TeacherAttendanceRegister[],
  ): void {
    const key = `${schoolId}:${teacherId}`;
    this.teacherAttendance.set(key, registers);
  }

  async getTeacherAttendance(
    schoolId: string,
    teacherId: string,
  ): Promise<TeacherAttendanceRegister[]> {
    const key = `${schoolId}:${teacherId}`;
    return this.teacherAttendance.get(key) ?? [];
  }

  setTeacherAssessments(
    schoolId: string,
    teacherId: string,
    assessments: TeacherAssessment[],
  ): void {
    const key = `${schoolId}:${teacherId}`;
    this.teacherAssessments.set(key, assessments);
  }

  async getTeacherAssessments(schoolId: string, teacherId: string): Promise<TeacherAssessment[]> {
    const key = `${schoolId}:${teacherId}`;
    return this.teacherAssessments.get(key) ?? [];
  }

  clear(): void {
    this.teacherClasses.clear();
    this.teacherStudents.clear();
    this.teacherTimetables.clear();
    this.teacherAttendance.clear();
    this.teacherAssessments.clear();
  }
}
