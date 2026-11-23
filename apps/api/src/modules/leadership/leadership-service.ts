import {
  type LeadershipContext,
  type LeadershipStore,
  LeadershipStoreError,
} from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";

/**
 * TD-9 Stage 1 service: maps store results to API errors. A record that is missing, in another
 * school, or not visible to the caller is always 404 RECORD_NOT_FOUND, so existence is never
 * disclosed. Record-level authorization lives in the store (leadership-rules.ts).
 */
export class LeadershipService {
  constructor(private readonly store: LeadershipStore) {}

  listReports(context: LeadershipContext, query: Parameters<LeadershipStore["listReports"]>[1]) {
    return this.run(() => this.store.listReports(context, query));
  }

  getReport(context: LeadershipContext, reportId: string) {
    return this.found("report", () => this.store.getReport(context, reportId));
  }

  createReport(context: LeadershipContext, input: Parameters<LeadershipStore["createReport"]>[1]) {
    return this.run(() => this.store.createReport(context, input));
  }

  updateReport(
    context: LeadershipContext,
    reportId: string,
    input: Parameters<LeadershipStore["updateReport"]>[2],
  ) {
    return this.found("report", () => this.store.updateReport(context, reportId, input));
  }

  submitReport(context: LeadershipContext, reportId: string) {
    return this.found("report", () => this.store.submitReport(context, reportId));
  }

  addReportEntry(
    context: LeadershipContext,
    reportId: string,
    input: Parameters<LeadershipStore["addReportEntry"]>[2],
  ) {
    return this.found("report", () => this.store.addReportEntry(context, reportId, input));
  }

  listTasks(context: LeadershipContext, query: Parameters<LeadershipStore["listTasks"]>[1]) {
    return this.run(() => this.store.listTasks(context, query));
  }

  listTaskAssignees(context: LeadershipContext) {
    return this.run(() => this.store.listTaskAssignees(context));
  }

  getTask(context: LeadershipContext, taskId: string) {
    return this.found("task", () => this.store.getTask(context, taskId));
  }

  createTask(context: LeadershipContext, input: Parameters<LeadershipStore["createTask"]>[1]) {
    return this.run(() => this.store.createTask(context, input));
  }

  updateTask(
    context: LeadershipContext,
    taskId: string,
    input: Parameters<LeadershipStore["updateTask"]>[2],
  ) {
    return this.found("task", () => this.store.updateTask(context, taskId, input));
  }

  addTaskEntry(
    context: LeadershipContext,
    taskId: string,
    input: Parameters<LeadershipStore["addTaskEntry"]>[2],
  ) {
    return this.found("task", () => this.store.addTaskEntry(context, taskId, input));
  }

  listMatters(context: LeadershipContext, query: Parameters<LeadershipStore["listMatters"]>[1]) {
    return this.run(() => this.store.listMatters(context, query));
  }

  listMatterRecipients(context: LeadershipContext) {
    return this.run(() => this.store.listMatterRecipients(context));
  }

  getMatter(context: LeadershipContext, matterId: string) {
    return this.found("matter", () => this.store.getMatter(context, matterId));
  }

  createMatter(context: LeadershipContext, input: Parameters<LeadershipStore["createMatter"]>[1]) {
    return this.run(() => this.store.createMatter(context, input));
  }

  addMatterEntry(
    context: LeadershipContext,
    matterId: string,
    input: Parameters<LeadershipStore["addMatterEntry"]>[2],
  ) {
    return this.found("matter", () => this.store.addMatterEntry(context, matterId, input));
  }

  private async found<T>(resource: string, operation: () => Promise<T | null>): Promise<T> {
    const result = await this.run(operation);
    if (result === null) {
      throw new ApiError(404, "RECORD_NOT_FOUND", `The requested ${resource} was not found.`);
    }
    return result;
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof LeadershipStoreError) throw mapStoreError(error);
      throw error;
    }
  }
}

function mapStoreError(error: LeadershipStoreError): ApiError {
  switch (error.code) {
    case "NOT_FOUND":
      return new ApiError(404, "RECORD_NOT_FOUND", error.message);
    case "SCHOOL_NOT_FOUND":
      return new ApiError(404, error.code, error.message);
    case "FORBIDDEN":
      return new ApiError(403, "FORBIDDEN", error.message);
    case "INVALID_STATE":
      return new ApiError(409, error.code, error.message);
    case "INVALID_RELATIONSHIP":
    case "SELF_ASSIGNMENT":
      return new ApiError(400, error.code, error.message);
  }
}
