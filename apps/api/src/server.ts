import {
  createDatabaseClient,
  PrismaAdmissionsStore,
  PrismaAssessmentStore,
  PrismaFinanceStore,
  PrismaIdentityStore,
  PrismaAttendanceFollowUpStore,
  PrismaCalendarStore,
  PrismaLeadershipStore,
  PrismaLibraryStore,
  PrismaNotificationStore,
  PrismaPlatformAdminStore,
  PrismaSchoolConfigurationStore,
  PrismaSchoolOperationsStore,
  PrismaStaffStore,
} from "@elimara/database";

import pino from "pino";
import { ZodError } from "zod";
import { createApp } from "./app.js";
import { loadEnvironment, parseEnvironment } from "./config/env.js";
import { createRequestLogger } from "./http/middleware/request-logger.js";
import { executeWithTimeout } from "./http/utils/timeout.js";
import { AdmissionsService } from "./modules/admissions/admissions-service.js";
import { AssessmentService } from "./modules/assessments/assessment-service.js";
import { AttendanceService } from "./modules/attendance/attendance-service.js";
import { NotificationService } from "./modules/communication/notification-service.js";
import { NotificationTemplateRegistry } from "./modules/communication/notification-templates.js";
import {
  InAppNotificationProvider,
  NotificationWorker,
} from "./modules/communication/notification-worker.js";
import { FinanceService } from "./modules/finance/finance-service.js";
import { AuthService } from "./modules/identity/auth-service.js";
import { argon2PasswordHasher } from "./modules/identity/password-hasher.js";
import { AttendanceFollowUpService } from "./modules/attendance-follow-up/attendance-follow-up-service.js";
import { CalendarService } from "./modules/calendar/calendar-service.js";
import { LeadershipService } from "./modules/leadership/leadership-service.js";
import { LibraryService } from "./modules/library/library-service.js";
import { PlatformAdminService } from "./modules/platform-admin/platform-admin-service.js";
import { SubscriptionProcessor } from "./modules/platform-admin/subscription-processor.js";
import { ReportsService } from "./modules/reports/reports-service.js";
import { SchoolConfigurationService } from "./modules/schools/school-configuration-service.js";
import { StaffService } from "./modules/staff/staff-service.js";
import { TimetableService } from "./modules/timetable/timetable-service.js";
import { PrismaTeachingStore } from "./modules/teaching/teaching-store.js";
import { TeachingService } from "./modules/teaching/teaching-service.js";
import { PrismaParentStore } from "./modules/parent/parent-store.js";
import { ParentService } from "./modules/parent/parent-service.js";

async function startServer() {
  loadEnvironment();
  const config = parseEnvironment(process.env);
  const logger = pino({ level: config.LOG_LEVEL });
  const maskedDbUrl = config.DATABASE_URL.replace(/:[^:@]+@/, ":***@");
  logger.info({ database: maskedDbUrl, dbTimeout: config.DATABASE_READY_TIMEOUT_MS }, "Database target configured");
  const database = createDatabaseClient(config.DATABASE_URL);
  const identityStore = new PrismaIdentityStore(database);
  const admissionsStore = new PrismaAdmissionsStore(database);
  const schoolConfigurationStore = new PrismaSchoolConfigurationStore(database);
  const staffStore = new PrismaStaffStore(database);
  const operationsStore = new PrismaSchoolOperationsStore(database);
  const assessmentStore = new PrismaAssessmentStore(database);
  const financeStore = new PrismaFinanceStore(database);
  const notificationStore = new PrismaNotificationStore(database);
  const libraryStore = new PrismaLibraryStore(database);
  const leadershipStore = new PrismaLeadershipStore(database);
  const platformAdminStore = new PrismaPlatformAdminStore(database);
  const authService = new AuthService(identityStore, argon2PasswordHasher, config);
  const admissionsService = new AdmissionsService(admissionsStore);
  const schoolConfigurationService = new SchoolConfigurationService(schoolConfigurationStore);
  const staffService = new StaffService(staffStore);
  const attendanceService = new AttendanceService(operationsStore);
  const timetableService = new TimetableService(operationsStore);
  const assessmentService = new AssessmentService(assessmentStore);
  const financeService = new FinanceService(financeStore);
  const notificationService = new NotificationService(
    notificationStore,
    new NotificationTemplateRegistry(),
  );
  const libraryService = new LibraryService(libraryStore);
  const leadershipService = new LeadershipService(leadershipStore);
  const calendarService = new CalendarService(new PrismaCalendarStore(database));
  const attendanceFollowUpService = new AttendanceFollowUpService(
    new PrismaAttendanceFollowUpStore(database),
  );
  const platformAdminService = new PlatformAdminService(
    platformAdminStore,
    identityStore,
    authService,
    config,
  );
  const teachingService = new TeachingService(new PrismaTeachingStore(database));
  const parentService = new ParentService(new PrismaParentStore(database));
  const reportsService = new ReportsService({
    admissions: admissionsService,
    attendance: attendanceService,
    assessments: assessmentService,
    finance: financeService,
    staff: staffService,
  });
  const notificationWorker = new NotificationWorker(
    notificationStore,
    [new InAppNotificationProvider()],
    {
      pollIntervalMilliseconds: 300_000,
      onError: (errorName) => logger.error({ errorName }, "Notification worker failure"),
    },
  );
  notificationWorker.start();
  // TD-5: in-app subscription reminders and expiry audit; never changes school status.
  const subscriptionProcessor = new SubscriptionProcessor(platformAdminStore, notificationStore, {
    onError: (errorName) => logger.error({ errorName }, "Subscription processor failure"),
  });
  subscriptionProcessor.start();
  const app = createApp(config, {
    checkDatabase: async () => {
      try {
        await executeWithTimeout(
          async () => {
            await database.$queryRaw`SELECT 1`;
          },
          config.DATABASE_READY_TIMEOUT_MS,
          "Database readiness check timed out.",
        );
      } catch (error) {
        logger.error(
          {
            errorName: error instanceof Error ? error.name : "UnknownError",
            message: error instanceof Error ? error.message : String(error),
          },
          "Database readiness check failed",
        );
        throw error;
      }
    },
    prisma: database,
    logger: createRequestLogger(config, logger),
    authService,
    admissionsService,
    schoolConfigurationService,
    staffService,
    attendanceService,
    timetableService,
    assessmentService,
    financeService,
    notificationService,
    reportsService,
    libraryService,
    leadershipService,
    attendanceFollowUpService,
    calendarService,
    platformAdminService,
    teachingService,
    parentService,
  });
  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT }, "API listening");
  });

  const shutdown = async (signal: NodeJS.Signals) => {
    logger.info({ signal }, "Shutting down");
    await notificationWorker.stop();
    await subscriptionProcessor.stop();
    server.close(async (error) => {
      await database.$disconnect();
      if (error) {
        logger.error({ errorName: error.name }, "HTTP server shutdown failed");
        process.exitCode = 1;
      }
    });
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

startServer().catch((error: unknown) => {
  const errorName = error instanceof Error ? error.name : "UnknownError";
  const issues =
    error instanceof ZodError
      ? error.issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        }))
      : undefined;
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorStack = error instanceof Error ? error.stack : undefined;
  console.error(
    JSON.stringify({
      level: "error",
      errorName,
      errorMessage,
      errorStack,
      message: "API startup failed",
      issues,
    }),
  );
  process.exitCode = 1;
});
