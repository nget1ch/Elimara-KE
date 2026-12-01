// apps/web/src/lib/libraryApi.ts
import { apiClient } from "@/lib/apiClient";
import type { Book, BookCopy, Borrower, Loan, Reservation, LibraryPolicy, AuditEntry } from "../../../../packages/database/src/models/library";

export const libraryApi = {
  // GET endpoints
  getDashboard: () => apiClient.get<any>("/library/dashboard"),
  getBooks: () => apiClient.get<Book[]>("/library/books"),
  getCopies: () => apiClient.get<BookCopy[]>("/library/copies"),
  getBorrowers: () => apiClient.get<Borrower[]>("/library/borrowers"),
  getLoans: () => apiClient.get<Loan[]>("/library/loans"),
  getReservations: () => apiClient.get<Reservation[]>("/library/reservations"),
  getPolicy: () => apiClient.get<LibraryPolicy>("/library/policy"),
  getAudit: () => apiClient.get<AuditEntry[]>("/library/audit"),
  getReturns: () => apiClient.get<any[]>("/library/returns"),
  getOverdues: () => apiClient.get<any[]>("/library/overdues"),
  // POST/PUT actions
  updatePolicy: (policy: LibraryPolicy) => apiClient.put("/library/policy", policy),
  markCopyStatus: (id: string, status: BookCopy["status"]) =>
    apiClient.patch(`/library/copies/${id}`, { status }),
  markLoanReturned: (id: string) => apiClient.post(`/library/loans/${id}/return`),
  markReservation: (id: string, status: Reservation["status"]) =>
    apiClient.patch(`/library/reservations/${id}`, { status }),
  contactOverdue: (id: string) => apiClient.post(`/library/overdue/${id}/contact`),
};
