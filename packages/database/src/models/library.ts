// Library domain models
// These are lightweight TypeScript interfaces used by the frontend. They are **not** persisted yet – actual DB schema will be added later.

export interface Book {
  id: string; // UUID or internal ID
  title: string;
  author: string;
  isbn?: string;
  publisher?: string;
  edition?: string;
  categories?: string[]; // category IDs or names
  archived?: boolean;
}

export interface BookCopy {
  id: string; // unique accession number or barcode
  bookId: string; // reference to Book.id
  location?: string; // shelf / section label
  status: "available" | "loaned" | "reserved" | "lost" | "damaged";
  conditionNotes?: string;
}

export interface Borrower {
  id: string; // maps to existing Elimara user ID (student or staff)
  type: "student" | "staff";
  name: string;
  email?: string;
  // Additional fields like class/grade can be added later
}

export interface Loan {
  id: string;
  copyId: string; // BookCopy.id
  borrowerId: string; // Borrower.id
  borrowedAt: string; // ISO date string
  dueDate: string; // ISO date string
  returnedAt?: string; // ISO date string when returned
}

export interface Reservation {
  id: string;
  copyId?: string; // optional – may be waiting for a specific copy
  bookId: string;
  borrowerId: string;
  requestedAt: string; // ISO date
  expiresAt?: string; // when reservation expires
  status: "pending" | "approved" | "rejected" | "fulfilled" | "cancelled";
}

export interface LibraryPolicy {
  borrowingLimit: number; // max items per borrower
  loanPeriodDays: number; // default loan length
  renewalLimit: number; // how many times a loan can be renewed
  reservationHoldDays: number; // how long a reservation stays active
}

export interface AuditEntry {
  id: string;
  action: string; // e.g., "book.created", "loan.issued"
  performedBy: string; // user ID
  performedAt: string; // ISO timestamp
  details?: Record<string, unknown>;
}
