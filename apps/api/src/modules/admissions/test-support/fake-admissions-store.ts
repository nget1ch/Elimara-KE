import { randomUUID } from "node:crypto";
import type {
  AdmissionApplicationPageQuery,
  AdmissionApplicationRecord,
  AdmissionsStore,
  AdmitApplicationInput,
  AdmitApplicationResult,
  ApplicationTransitionInput,
  ChangeStudentStatusInput,
  CreateAdmissionApplicationInput,
  CreateGuardianInput,
  CreateStudentGuardianInput,
  CreateStudentTransferInput,
  EntityPage,
  GuardianStudentRecord,
  GuardianPageQuery,
  GuardianProfileRevisionRecord,
  GuardianRecord,
  ProfileHistoryQuery,
  RemoveStudentGuardianInput,
  StudentGuardianRecord,
  StudentPageQuery,
  StudentPlacementRecord,
  StudentProfileRevisionRecord,
  StudentRecord,
  StudentTransferBranchRecord,
  StudentTransferEventRecord,
  StudentTransferPageQuery,
  StudentTransferRecord,
  TransitionStudentTransferInput,
  UpdateAdmissionApplicationInput,
  UpdateGuardianInput,
  UpdateStudentGuardianInput,
  UpdateStudentProfileInput,
} from "@elimara/database";
import { AdmissionsStoreError } from "@elimara/database";

export class FakeAdmissionsStore implements AdmissionsStore {
  readonly applications = new Map<string, AdmissionApplicationRecord>();
  readonly students = new Map<string, StudentRecord>();
  readonly guardians = new Map<string, GuardianRecord>();
  readonly studentGuardians: StudentGuardianRecord[] = [];
  readonly placements: StudentPlacementRecord[] = [];
  readonly studentRevisions: StudentProfileRevisionRecord[] = [];
  readonly guardianRevisions: GuardianProfileRevisionRecord[] = [];
  readonly studentTransfers = new Map<string, StudentTransferRecord>();
  readonly transferBranches = new Map<string, StudentTransferBranchRecord[]>();
  readonly idempotency = new Map<string, { fingerprint: string; applicationId: string }>();
  private readonly applicationSchools = new Map<string, string>();
  private readonly studentSchools = new Map<string, string>();
  private readonly guardianSchools = new Map<string, string>();
  private readonly numberSequences = new Map<string, number>();

  seedTransferBranchesForTest(schoolId: string, branches: StudentTransferBranchRecord[]): void {
    this.transferBranches.set(schoolId, branches);
  }

  seedStudentForTest(schoolId: string, student: StudentRecord): void {
    this.students.set(student.id, student);
    this.studentSchools.set(student.id, schoolId);
  }

  async createApplication(input: CreateAdmissionApplicationInput) {
    const key = `${input.schoolId}:${input.actorUserId}:${input.idempotencyKey}`;
    const existing = this.idempotency.get(key);
    if (existing) {
      if (existing.fingerprint !== input.requestFingerprint) {
        throw new AdmissionsStoreError("IDEMPOTENCY_KEY_REUSED", "Idempotency key reused.");
      }
      const replay = this.applications.get(existing.applicationId);
      if (!replay) throw new Error("Missing fake application.");
      return replay;
    }
    const duplicate = [...this.applications.values()].some(
      (application) =>
        this.applicationSchools.get(application.id) === input.schoolId &&
        application.givenName.toLowerCase() === input.givenName.toLowerCase() &&
        application.familyName.toLowerCase() === input.familyName.toLowerCase() &&
        (input.dateOfBirth === undefined ||
          application.dateOfBirth?.toISOString().slice(0, 10) === input.dateOfBirth),
    );
    const record: AdmissionApplicationRecord = {
      id: randomUUID(),
      status: "DRAFT",
      possibleDuplicate: duplicate,
      givenName: input.givenName,
      middleName: input.middleName ?? null,
      familyName: input.familyName,
      dateOfBirth: input.dateOfBirth ? asDate(input.dateOfBirth) : null,
      guardians: input.guardians.map((guardian) => {
        const existingGuardian =
          "existingGuardianId" in guardian
            ? this.guardians.get(guardian.existingGuardianId)
            : undefined;
        if ("existingGuardianId" in guardian && !existingGuardian) {
          throw new AdmissionsStoreError("PARENT_NOT_FOUND", "Guardian not found.");
        }
        return {
          id: randomUUID(),
          guardianId: existingGuardian?.id ?? null,
          givenName:
            existingGuardian?.givenName ?? ("givenName" in guardian ? guardian.givenName : ""),
          middleName:
            existingGuardian?.middleName ??
            ("middleName" in guardian ? (guardian.middleName ?? null) : null),
          familyName:
            existingGuardian?.familyName ?? ("familyName" in guardian ? guardian.familyName : ""),
          email: existingGuardian?.email ?? ("email" in guardian ? (guardian.email ?? null) : null),
          phone: existingGuardian?.phone ?? ("phone" in guardian ? (guardian.phone ?? null) : null),
          relationship: guardian.relationship,
          authorizedAccess: guardian.authorizedAccess,
        };
      }),
      createdAt: new Date(),
      updatedAt: new Date(),
      submittedAt: null,
      reviewedAt: null,
      acceptedAt: null,
      rejectedAt: null,
      withdrawnAt: null,
      admittedAt: null,
      studentId: null,
    };
    this.applications.set(record.id, record);
    this.applicationSchools.set(record.id, input.schoolId);
    this.idempotency.set(key, { fingerprint: input.requestFingerprint, applicationId: record.id });
    return record;
  }

  async listApplications(
    schoolId: string,
    query: AdmissionApplicationPageQuery,
  ): Promise<EntityPage<AdmissionApplicationRecord>> {
    const values = [...this.applications.values()]
      .filter((application) => this.applicationSchools.get(application.id) === schoolId)
      .filter((application) => !query.status || application.status === query.status)
      .filter(
        (application) =>
          !query.search ||
          `${application.givenName} ${application.middleName ?? ""} ${application.familyName}`
            .toLowerCase()
            .includes(query.search.toLowerCase()),
      );
    return { items: values.slice(query.offset, query.offset + query.limit), total: values.length };
  }

  async getApplication(schoolId: string, id: string) {
    return this.applicationSchools.get(id) === schoolId
      ? (this.applications.get(id) ?? null)
      : null;
  }

  async updateDraftApplication(input: UpdateAdmissionApplicationInput) {
    const current =
      this.applicationSchools.get(input.id) === input.schoolId
        ? this.applications.get(input.id)
        : undefined;
    if (!current) return null;
    if (current.status !== "DRAFT") {
      throw new AdmissionsStoreError("INVALID_TRANSITION", "Application is not a draft.");
    }
    const updated = {
      ...current,
      possibleDuplicate: [...this.applications.values()].some(
        (application) =>
          application.id !== current.id &&
          this.applicationSchools.get(application.id) === input.schoolId &&
          application.givenName.toLowerCase() === input.givenName.toLowerCase() &&
          application.familyName.toLowerCase() === input.familyName.toLowerCase() &&
          (input.dateOfBirth === undefined ||
            application.dateOfBirth?.toISOString().slice(0, 10) === input.dateOfBirth),
      ),
      givenName: input.givenName,
      middleName: input.middleName ?? null,
      familyName: input.familyName,
      dateOfBirth: input.dateOfBirth ? asDate(input.dateOfBirth) : null,
      updatedAt: new Date(),
    };
    this.applications.set(input.id, updated);
    return updated;
  }

  async transitionApplication(input: ApplicationTransitionInput) {
    const current =
      this.applicationSchools.get(input.id) === input.schoolId
        ? this.applications.get(input.id)
        : undefined;
    if (!current) return null;
    const allowed: Record<ApplicationTransitionInput["transition"], string[]> = {
      submit: ["DRAFT"],
      review: ["SUBMITTED", "UNDER_REVIEW"],
      accept: ["UNDER_REVIEW"],
      reject: ["UNDER_REVIEW"],
      withdraw: ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "ACCEPTED"],
    };
    const targets = {
      submit: "SUBMITTED",
      review: "UNDER_REVIEW",
      accept: "ACCEPTED",
      reject: "REJECTED",
      withdraw: "WITHDRAWN",
    } as const;
    if (!allowed[input.transition].includes(current.status)) {
      if (
        current.status === targets[input.transition] &&
        ["submit", "review", "accept", "reject", "withdraw"].includes(input.transition)
      ) {
        return current;
      }
      throw new AdmissionsStoreError("INVALID_TRANSITION", "Invalid application transition.");
    }
    const now = new Date();
    const updated = {
      ...current,
      status: targets[input.transition],
      updatedAt: now,
      ...(input.transition === "submit" ? { submittedAt: now } : {}),
      ...(input.transition === "review" ? { reviewedAt: now } : {}),
      ...(input.transition === "accept" ? { acceptedAt: now } : {}),
      ...(input.transition === "reject" ? { rejectedAt: now } : {}),
      ...(input.transition === "withdraw" ? { withdrawnAt: now } : {}),
    };
    this.applications.set(input.id, updated);
    return updated;
  }

  async admitApplication(input: AdmitApplicationInput): Promise<AdmitApplicationResult | null> {
    const application =
      this.applicationSchools.get(input.id) === input.schoolId
        ? this.applications.get(input.id)
        : undefined;
    if (!application) return null;
    const prior = [...this.students.values()].find(
      (student) => student.admissionApplicationId === input.id,
    );
    if (application.status === "ADMITTED" && prior) {
      const matching = this.placements.some(
        (placement) =>
          placement.studentId === prior.id &&
          placement.academicYearId === input.academicYearId &&
          placement.classId === input.classId &&
          placement.streamId === (input.streamId ?? null),
      );
      if (!matching) throw new AdmissionsStoreError("INVALID_TRANSITION", "Placement mismatch.");
      return { student: prior, replayed: true };
    }
    if (application.status !== "ACCEPTED") {
      throw new AdmissionsStoreError("INVALID_TRANSITION", "Application is not accepted.");
    }
    const counterKey = `${input.schoolId}:${input.academicYearId}`;
    const sequence = (this.numberSequences.get(counterKey) ?? 0) + 1;
    this.numberSequences.set(counterKey, sequence);
    const now = new Date();
    const student: StudentRecord = {
      id: randomUUID(),
      admissionNumber: `2026/${String(sequence).padStart(3, "0")}`,
      admissionYearId: input.academicYearId,
      admissionApplicationId: input.id,
      givenName: application.givenName,
      middleName: application.middleName,
      familyName: application.familyName,
      dateOfBirth: application.dateOfBirth,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    };
    this.students.set(student.id, student);
    this.studentSchools.set(student.id, input.schoolId);
    this.placements.push({
      id: randomUUID(),
      studentId: student.id,
      academicYearId: input.academicYearId,
      classId: input.classId,
      streamId: input.streamId ?? null,
      branchId: null,
      startedAt: now,
      endedAt: null,
    });
    for (const applicationGuardian of application.guardians) {
      let guardianId = applicationGuardian.guardianId;
      if (!guardianId) {
        const guardian = this.makeGuardian({
          schoolId: input.schoolId,
          givenName: applicationGuardian.givenName,
          middleName: applicationGuardian.middleName,
          familyName: applicationGuardian.familyName,
          email: applicationGuardian.email,
          phone: applicationGuardian.phone,
        });
        guardianId = guardian.id;
      }
      const guardian = this.guardians.get(guardianId);
      if (!guardian) throw new AdmissionsStoreError("PARENT_NOT_FOUND", "Guardian not found.");
      this.studentGuardians.push({
        id: randomUUID(),
        studentId: student.id,
        guardianId,
        relationship: applicationGuardian.relationship,
        authorizedAccess: applicationGuardian.authorizedAccess,
        guardian,
      });
    }
    this.applications.set(input.id, {
      ...application,
      status: "ADMITTED",
      admittedAt: now,
      updatedAt: now,
      studentId: student.id,
    });
    return { student, replayed: false };
  }

  async listStudents(schoolId: string, query: StudentPageQuery) {
    const values = [...this.students.values()].filter(
      (student) =>
        this.studentSchools.get(student.id) === schoolId &&
        (!query.status || student.status === query.status) &&
        (!query.search ||
          `${student.admissionNumber} ${student.givenName} ${student.familyName}`
            .toLowerCase()
            .includes(query.search.toLowerCase())),
    );
    return { items: values.slice(query.offset, query.offset + query.limit), total: values.length };
  }

  async getStudent(schoolId: string, id: string) {
    return this.studentSchools.get(id) === schoolId ? (this.students.get(id) ?? null) : null;
  }

  async updateStudentProfile(input: UpdateStudentProfileInput) {
    const current =
      this.studentSchools.get(input.id) === input.schoolId
        ? this.students.get(input.id)
        : undefined;
    if (!current) return null;
    this.studentRevisions.push({
      id: randomUUID(),
      studentId: current.id,
      givenName: current.givenName,
      middleName: current.middleName,
      familyName: current.familyName,
      dateOfBirth: current.dateOfBirth,
      recordedAt: new Date(),
    });
    const updated = {
      ...current,
      ...(input.givenName !== undefined ? { givenName: input.givenName } : {}),
      ...(input.middleName !== undefined ? { middleName: input.middleName } : {}),
      ...(input.familyName !== undefined ? { familyName: input.familyName } : {}),
      ...(input.dateOfBirth !== undefined
        ? { dateOfBirth: input.dateOfBirth ? asDate(input.dateOfBirth) : null }
        : {}),
      updatedAt: new Date(),
    };
    this.students.set(input.id, updated);
    return updated;
  }

  async changeStudentStatus(input: ChangeStudentStatusInput) {
    const current =
      this.studentSchools.get(input.id) === input.schoolId
        ? this.students.get(input.id)
        : undefined;
    if (!current) return null;
    if (current.status !== "ACTIVE") {
      throw new AdmissionsStoreError("INVALID_TRANSITION", "Student is already terminal.");
    }
    const updated = { ...current, status: input.status, updatedAt: new Date() };
    this.students.set(input.id, updated);
    return updated;
  }

  async listStudentTransferBranches(schoolId: string) {
    return this.transferBranches.get(schoolId) ?? [];
  }

  async listStudentTransfers(schoolId: string, query: StudentTransferPageQuery) {
    const values = [...this.studentTransfers.values()]
      .filter(
        (transfer) =>
          (transfer.sourceSchoolId === schoolId || transfer.destinationSchoolId === schoolId) &&
          (!query.branchId ||
            transfer.sourceBranchId === query.branchId ||
            transfer.destinationBranchId === query.branchId ||
            (query.includeUnassignedIncoming === true &&
              transfer.type === "INTER_SCHOOL" &&
              transfer.status === "APPROVED" &&
              transfer.destinationSchoolId === schoolId &&
              transfer.destinationBranchId === null)) &&
          (!query.type || transfer.type === query.type) &&
          (!query.status || transfer.status === query.status) &&
          (!query.search ||
            `${transfer.givenName} ${transfer.middleName ?? ""} ${transfer.familyName} ${transfer.sourceSchoolName} ${transfer.reason}`
              .toLowerCase()
              .includes(query.search.toLowerCase())),
      )
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
    return { items: values.slice(query.offset, query.offset + query.limit), total: values.length };
  }

  async getStudentTransfer(schoolId: string, id: string) {
    const transfer = this.studentTransfers.get(id);
    return transfer &&
      (transfer.sourceSchoolId === schoolId || transfer.destinationSchoolId === schoolId)
      ? transfer
      : null;
  }

  async createStudentTransfer(input: CreateStudentTransferInput): Promise<StudentTransferRecord> {
    const student = await this.getStudent(input.schoolId, input.studentId);
    if (student?.status !== "ACTIVE") {
      throw new AdmissionsStoreError("NOT_FOUND", "Student not found.");
    }
    const placement = this.placements.find(
      (item) =>
        item.studentId === student.id &&
        this.studentSchools.get(student.id) === input.schoolId &&
        item.endedAt === null,
    );
    if (!placement || placement.branchId !== input.expectedSourceBranchId) {
      throw new AdmissionsStoreError("CONCURRENT_CHANGE", "Student placement changed.");
    }
    const destinationSchoolId =
      input.type === "INTERNAL" ? input.schoolId : input.destinationSchoolId;
    if (
      !destinationSchoolId ||
      (input.type === "INTER_SCHOOL" && destinationSchoolId === input.schoolId)
    ) {
      throw new AdmissionsStoreError("INVALID_TRANSITION", "Invalid destination school.");
    }
    const now = new Date();
    const event: StudentTransferEventRecord = {
      id: randomUUID(),
      side: "SOURCE",
      actorUserId: input.actorUserId,
      fromStatus: null,
      toStatus: "PENDING",
      action: "INITIATED",
      reason: input.reason,
      requestId: input.requestId,
      occurredAt: now,
    };
    const record: StudentTransferRecord = {
      id: randomUUID(),
      sourceSchoolId: input.schoolId,
      destinationSchoolId,
      sourceStudentId: student.id,
      sourcePlacementId: placement.id,
      sourceBranchId: placement.branchId,
      destinationBranchId: input.type === "INTERNAL" ? (input.destinationBranchId ?? null) : null,
      destinationAcademicYearId:
        input.type === "INTERNAL" ? (input.destinationAcademicYearId ?? null) : null,
      destinationClassId: input.type === "INTERNAL" ? (input.destinationClassId ?? null) : null,
      destinationStreamId: input.type === "INTERNAL" ? (input.destinationStreamId ?? null) : null,
      type: input.type,
      status: "PENDING",
      reason: input.reason,
      effectiveDate: asDate(input.effectiveDate),
      sourceSchoolName: "Elimara School",
      givenName: student.givenName,
      middleName: student.middleName,
      familyName: student.familyName,
      dateOfBirth: student.dateOfBirth,
      createdByUserId: input.actorUserId,
      approvedByUserId: null,
      approvedAt: null,
      destinationAcceptedById: null,
      destinationAcceptedAt: null,
      completedByUserId: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
      events: [event],
    };
    this.studentTransfers.set(record.id, record);
    return record;
  }

  async transitionStudentTransfer(input: TransitionStudentTransferInput) {
    const record = await this.getStudentTransfer(input.schoolId, input.id);
    if (!record) return null;
    const sourceSide = record.sourceSchoolId === input.schoolId;
    const destinationSide = record.destinationSchoolId === input.schoolId;
    if (
      input.expectedSourceBranchId !== undefined &&
      record.sourceBranchId !== input.expectedSourceBranchId
    ) {
      throw new AdmissionsStoreError("CONCURRENT_CHANGE", "Source branch changed.");
    }
    if (
      input.expectedDestinationBranchId !== undefined &&
      input.action !== "accept" &&
      record.destinationBranchId !== input.expectedDestinationBranchId
    ) {
      throw new AdmissionsStoreError("CONCURRENT_CHANGE", "Destination branch changed.");
    }
    const now = new Date();
    const addEvent = (fromStatus: StudentTransferRecord["status"], action: string) => {
      record.events.push({
        id: randomUUID(),
        side:
          input.schoolId === record.destinationSchoolId && input.schoolId !== record.sourceSchoolId
            ? "DESTINATION"
            : "SOURCE",
        actorUserId: input.actorUserId,
        fromStatus,
        toStatus: record.status,
        action,
        reason: input.decisionReason ?? null,
        requestId: input.requestId,
        occurredAt: now,
      });
    };
    const previousStatus = record.status;
    if (input.action === "approve" || input.action === "reject") {
      const sourceReview = sourceSide && record.status === "PENDING";
      const destinationRejection =
        input.action === "reject" &&
        record.type === "INTER_SCHOOL" &&
        destinationSide &&
        record.status === "APPROVED" &&
        !record.destinationAcceptedAt;
      if (
        (input.action === "approve" && !sourceReview) ||
        (input.action === "reject" && !sourceReview && !destinationRejection)
      ) {
        throw new AdmissionsStoreError("INVALID_TRANSITION", "Transfer cannot be reviewed.");
      }
      if (
        input.action === "approve" &&
        record.type === "INTER_SCHOOL" &&
        record.createdByUserId === input.actorUserId
      ) {
        throw new AdmissionsStoreError(
          "SELF_APPROVAL_NOT_ALLOWED",
          "The person who initiated this outgoing transfer cannot approve it.",
        );
      }
      record.status = input.action === "approve" ? "APPROVED" : "REJECTED";
      if (input.action === "approve") {
        record.approvedByUserId = input.actorUserId;
        record.approvedAt = now;
      }
    } else if (input.action === "accept") {
      if (
        record.type !== "INTER_SCHOOL" ||
        !destinationSide ||
        record.status !== "APPROVED" ||
        record.destinationAcceptedAt ||
        !input.destinationAcademicYearId ||
        !input.destinationClassId
      ) {
        throw new AdmissionsStoreError("INVALID_TRANSITION", "Transfer cannot be accepted.");
      }
      const destinationBranchId = input.destinationBranchId ?? null;
      if (
        input.expectedDestinationBranchId !== undefined &&
        destinationBranchId !== input.expectedDestinationBranchId
      ) {
        throw new AdmissionsStoreError("CONCURRENT_CHANGE", "Destination branch changed.");
      }
      record.destinationBranchId = destinationBranchId;
      record.destinationAcademicYearId = input.destinationAcademicYearId;
      record.destinationClassId = input.destinationClassId;
      record.destinationStreamId = input.destinationStreamId ?? null;
      record.destinationAcceptedById = input.actorUserId;
      record.destinationAcceptedAt = now;
    } else if (input.action === "cancel") {
      if (
        !sourceSide ||
        (record.status !== "PENDING" && record.status !== "APPROVED") ||
        record.destinationAcceptedAt
      ) {
        throw new AdmissionsStoreError("INVALID_TRANSITION", "Transfer cannot be cancelled.");
      }
      record.status = "CANCELLED";
    } else {
      if (
        !sourceSide ||
        record.status !== "APPROVED" ||
        (record.type === "INTER_SCHOOL" && !record.destinationAcceptedAt) ||
        record.effectiveDate > asDate(new Date().toISOString().slice(0, 10))
      ) {
        throw new AdmissionsStoreError("INVALID_TRANSITION", "Transfer cannot be completed.");
      }
      const yearId = record.destinationAcademicYearId;
      const classId = record.destinationClassId;
      if (!yearId || !classId) {
        throw new AdmissionsStoreError("INVALID_TRANSITION", "Receiving placement is incomplete.");
      }
      const sourcePlacement = this.placements.find((item) => item.id === record.sourcePlacementId);
      if (!sourcePlacement || sourcePlacement.endedAt) {
        throw new AdmissionsStoreError("INVALID_TRANSITION", "Source placement is not current.");
      }
      sourcePlacement.endedAt = record.effectiveDate;
      if (record.type === "INTERNAL") {
        this.placements.push({
          id: randomUUID(),
          studentId: record.sourceStudentId,
          academicYearId: yearId,
          classId,
          streamId: record.destinationStreamId,
          branchId: record.destinationBranchId,
          startedAt: record.effectiveDate,
          endedAt: null,
        });
      } else {
        const source = this.students.get(record.sourceStudentId);
        if (!source) throw new AdmissionsStoreError("NOT_FOUND", "Student not found.");
        const sequenceKey = `${record.destinationSchoolId}:${yearId}`;
        const sequence = (this.numberSequences.get(sequenceKey) ?? 0) + 1;
        this.numberSequences.set(sequenceKey, sequence);
        const receivingStudent: StudentRecord = {
          ...source,
          id: randomUUID(),
          admissionApplicationId: null,
          admissionYearId: yearId,
          admissionNumber: `2026/${String(sequence).padStart(3, "0")}`,
          status: "ACTIVE",
          createdAt: now,
          updatedAt: now,
        };
        this.students.set(receivingStudent.id, receivingStudent);
        this.studentSchools.set(receivingStudent.id, record.destinationSchoolId);
        this.placements.push({
          id: randomUUID(),
          studentId: receivingStudent.id,
          academicYearId: yearId,
          classId,
          streamId: record.destinationStreamId,
          branchId: record.destinationBranchId,
          startedAt: record.effectiveDate,
          endedAt: null,
        });
        const transferred = { ...source, status: "TRANSFERRED" as const, updatedAt: now };
        this.students.set(source.id, transferred);
      }
      record.status = "COMPLETED";
      record.completedByUserId = input.actorUserId;
      record.completedAt = now;
    }
    record.updatedAt = now;
    const eventAction = {
      approve: "APPROVED",
      reject: "REJECTED",
      accept: "ACCEPTED",
      cancel: "CANCELLED",
      complete: "COMPLETED",
    }[input.action];
    addEvent(previousStatus, eventAction);
    return record;
  }

  async listGuardians(schoolId: string, query: GuardianPageQuery) {
    const values = [...this.guardians.values()].filter(
      (guardian) =>
        this.guardianSchools.get(guardian.id) === schoolId &&
        (!query.search ||
          `${guardian.givenName} ${guardian.familyName} ${guardian.email ?? ""} ${guardian.phone ?? ""}`
            .toLowerCase()
            .includes(query.search.toLowerCase())),
    );
    return { items: values.slice(query.offset, query.offset + query.limit), total: values.length };
  }

  async getGuardian(schoolId: string, id: string) {
    return this.guardianSchools.get(id) === schoolId ? (this.guardians.get(id) ?? null) : null;
  }

  async createGuardian(input: CreateGuardianInput) {
    return this.makeGuardian(input);
  }

  async updateGuardian(input: UpdateGuardianInput) {
    const current =
      this.guardianSchools.get(input.id) === input.schoolId
        ? this.guardians.get(input.id)
        : undefined;
    if (!current) return null;
    const updated = {
      ...current,
      ...(input.givenName !== undefined ? { givenName: input.givenName } : {}),
      ...(input.middleName !== undefined ? { middleName: input.middleName } : {}),
      ...(input.familyName !== undefined ? { familyName: input.familyName } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      updatedAt: new Date(),
    };
    this.guardians.set(input.id, updated);
    this.guardianRevisions.push({
      id: randomUUID(),
      guardianId: current.id,
      givenName: current.givenName,
      middleName: current.middleName,
      familyName: current.familyName,
      email: current.email,
      phone: current.phone,
      recordedAt: new Date(),
    });
    return updated;
  }

  async listStudentGuardians(schoolId: string, studentId: string) {
    if (this.studentSchools.get(studentId) !== schoolId) return null;
    return this.studentGuardians.filter((link) => link.studentId === studentId);
  }

  async listGuardianStudents(
    schoolId: string,
    guardianId: string,
  ): Promise<GuardianStudentRecord[] | null> {
    if (this.guardianSchools.get(guardianId) !== schoolId) return null;
    return this.studentGuardians
      .filter(
        (link) =>
          link.guardianId === guardianId && this.studentSchools.get(link.studentId) === schoolId,
      )
      .flatMap((link) => {
        const student = this.students.get(link.studentId);
        if (!student) return [];
        return [
          {
            id: link.id,
            studentId: link.studentId,
            guardianId: link.guardianId,
            relationship: link.relationship,
            authorizedAccess: link.authorizedAccess,
            student: {
              id: student.id,
              admissionNumber: student.admissionNumber,
              givenName: student.givenName,
              middleName: student.middleName,
              familyName: student.familyName,
              status: student.status,
            },
          },
        ];
      });
  }

  async createStudentGuardian(input: CreateStudentGuardianInput) {
    const guardian = this.guardians.get(input.guardianId);
    this.assertExpectedStudentBranch(input.schoolId, input.studentId, input.expectedBranchId);
    if (
      !guardian ||
      this.guardianSchools.get(input.guardianId) !== input.schoolId ||
      this.studentSchools.get(input.studentId) !== input.schoolId
    ) {
      throw new AdmissionsStoreError("PARENT_NOT_FOUND", "Related record not found.");
    }
    if (
      this.studentGuardians.some(
        (link) => link.studentId === input.studentId && link.guardianId === input.guardianId,
      )
    ) {
      throw new AdmissionsStoreError("CONFIGURATION_CONFLICT", "Relationship already exists.");
    }
    const record = {
      id: randomUUID(),
      studentId: input.studentId,
      guardianId: input.guardianId,
      relationship: input.relationship,
      authorizedAccess: input.authorizedAccess,
      guardian,
    };
    this.studentGuardians.push(record);
    return record;
  }

  async updateStudentGuardian(input: UpdateStudentGuardianInput) {
    this.assertExpectedStudentBranch(input.schoolId, input.studentId, input.expectedBranchId);
    const current = this.studentGuardians.find(
      (link) =>
        this.studentSchools.get(input.studentId) === input.schoolId &&
        link.studentId === input.studentId &&
        link.guardianId === input.guardianId,
    );
    if (!current) return null;
    Object.assign(current, {
      ...(input.relationship !== undefined ? { relationship: input.relationship } : {}),
      ...(input.authorizedAccess !== undefined ? { authorizedAccess: input.authorizedAccess } : {}),
    });
    return current;
  }

  async removeStudentGuardian(input: RemoveStudentGuardianInput): Promise<boolean> {
    this.assertExpectedStudentBranch(input.schoolId, input.studentId, input.expectedBranchId);
    const index = this.studentGuardians.findIndex(
      (link) =>
        this.studentSchools.get(input.studentId) === input.schoolId &&
        this.guardianSchools.get(input.guardianId) === input.schoolId &&
        link.studentId === input.studentId &&
        link.guardianId === input.guardianId,
    );
    if (index < 0) return false;
    this.studentGuardians.splice(index, 1);
    return true;
  }

  async listStudentPlacements(schoolId: string, studentId: string) {
    if (this.studentSchools.get(studentId) !== schoolId) return null;
    return this.placements.filter((placement) => placement.studentId === studentId);
  }

  async listStudentProfileRevisions(
    schoolId: string,
    studentId: string,
    query: ProfileHistoryQuery,
  ) {
    if (this.studentSchools.get(studentId) !== schoolId) return null;
    const items = this.studentRevisions.filter((revision) => revision.studentId === studentId);
    return {
      items: items.slice(query.offset, query.offset + query.limit),
      total: items.length,
    };
  }

  async listGuardianProfileRevisions(
    schoolId: string,
    guardianId: string,
    query: ProfileHistoryQuery,
  ) {
    if (this.guardianSchools.get(guardianId) !== schoolId) return null;
    const items = this.guardianRevisions.filter((revision) => revision.guardianId === guardianId);
    return {
      items: items.slice(query.offset, query.offset + query.limit),
      total: items.length,
    };
  }

  private makeGuardian(input: {
    givenName: string;
    middleName?: string | null;
    familyName: string;
    email?: string | null;
    phone?: string | null;
    schoolId: string;
  }): GuardianRecord {
    const now = new Date();
    const record = {
      id: randomUUID(),
      givenName: input.givenName,
      middleName: input.middleName ?? null,
      familyName: input.familyName,
      email: input.email ?? null,
      phone: input.phone ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.guardians.set(record.id, record);
    this.guardianSchools.set(record.id, input.schoolId);
    return record;
  }

  private assertExpectedStudentBranch(
    schoolId: string,
    studentId: string,
    expectedBranchId: string | null,
  ): void {
    if (this.studentSchools.get(studentId) !== schoolId) {
      throw new AdmissionsStoreError("PARENT_NOT_FOUND", "Related record not found.");
    }
    const currentBranchId =
      this.placements
        .filter((placement) => placement.studentId === studentId && placement.endedAt === null)
        .sort((left, right) => right.startedAt.getTime() - left.startedAt.getTime())[0]?.branchId ??
      null;
    if (currentBranchId !== expectedBranchId) {
      throw new AdmissionsStoreError(
        "CONCURRENT_CHANGE",
        "The student's current branch changed. Retry the request.",
      );
    }
  }
}

function asDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}
