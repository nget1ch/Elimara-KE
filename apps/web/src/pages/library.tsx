// apps/web/src/pages/library.tsx
import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { BookOpen, Clock, BarChart2, Users } from "lucide-react";

// Mock data types
interface Book {
  id: string;
  title: string;
  author: string;
}
interface Loan {
  id: string;
  bookTitle: string;
  dueDate: string;
}
interface Reservation {
  id: string;
  bookTitle: string;
  requester: string;
}

export default function LibraryPage() {
  const { permissions } = useAuth();
  const [activeTab, setActiveTab] = useState("catalog");
  const [loading, setLoading] = useState(true);
  const [books, setBooks] = useState<Book[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);

  useEffect(() => {
    // Simulate fetch with mock data
    const fetchData = async () => {
      try {
        // Replace with real API calls when backend ready
        const mockBooks: Book[] = [
          { id: "1", title: "The Great Gatsby", author: "F. Scott Fitzgerald" },
          { id: "2", title: "1984", author: "George Orwell" },
          { id: "3", title: "To Kill a Mockingbird", author: "Harper Lee" },
        ];
        const mockLoans: Loan[] = [
          { id: "l1", bookTitle: "1984", dueDate: "2023-12-01" },
        ];
        const mockReservations: Reservation[] = [
          { id: "r1", bookTitle: "The Great Gatsby", requester: "Jane Doe" },
        ];
        setBooks(mockBooks);
        setLoans(mockLoans);
        setReservations(mockReservations);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Permission helpers
  const canViewCatalog = permissions?.includes("library.catalog.view");
  const canViewCirculation = permissions?.includes("library.circulation.view");
  const canViewReservations = permissions?.includes("library.reservations.view");
  const canViewReports = permissions?.includes("library.reports.view");

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Library</h1>
      </header>
      <div className="space-y-6">
        <div role="tablist" className="inline-flex h-10 items-center justify-center rounded-md bg-white p-1 border border-slate-200/80 shadow-xs">
          {canViewCatalog && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "catalog"}
              onClick={() => setActiveTab("catalog")}
              className={`inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-medium ${activeTab === "catalog" ? "bg-slate-100 text-slate-900" : "text-slate-600"}`}
            >
              <BookOpen className="h-4 w-4 text-indigo-600" /> Catalog
            </button>
          )}
          {canViewCirculation && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "circulation"}
              onClick={() => setActiveTab("circulation")}
              className={`inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-medium ${activeTab === "circulation" ? "bg-slate-100 text-slate-900" : "text-slate-600"}`}
            >
              <Clock className="h-4 w-4 text-indigo-600" /> Circulation
            </button>
          )}
          {canViewReservations && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "reservations"}
              onClick={() => setActiveTab("reservations")}
              className={`inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-medium ${activeTab === "reservations" ? "bg-slate-100 text-slate-900" : "text-slate-600"}`}
            >
              <Users className="h-4 w-4 text-indigo-600" /> Reservations
            </button>
          )}
          {canViewReports && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "reports"}
              onClick={() => setActiveTab("reports")}
              className={`inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-medium ${activeTab === "reports" ? "bg-slate-100 text-slate-900" : "text-slate-600"}`}
            >
              <BarChart2 className="h-4 w-4 text-indigo-600" /> Reports
            </button>
          )}
        </div>

        {/* Catalog Tab */}
        {canViewCatalog && activeTab === "catalog" && (
          <div role="tabpanel" className="space-y-4">
            {loading ? (
              <div className="animate-pulse space-y-2">
                <div className="h-6 bg-slate-200 rounded w-3/4" />
                <div className="h-4 bg-slate-200 rounded w-1/2" />
              </div>
            ) : books.length === 0 ? (
              <p className="text-sm text-slate-600">No books available.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {books.map((book) => (
                  <Card key={book.id} className="bg-white border-slate-200/80 shadow-xs">
                    <CardHeader>
                      <CardTitle className="text-indigo-600">{book.title}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-slate-600">by {book.author}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Circulation Tab */}
        {canViewCirculation && activeTab === "circulation" && (
          <div role="tabpanel" className="space-y-4">
            {loading ? (
              <div className="animate-pulse space-y-2">
                <div className="h-6 bg-slate-200 rounded w-3/4" />
              </div>
            ) : loans.length === 0 ? (
              <p className="text-sm text-slate-600">No active loans.</p>
            ) : (
              <div className="space-y-2">
                {loans.map((loan) => (
                  <Card key={loan.id} className="bg-white border-slate-200/80 shadow-xs flex items-center justify-between p-4">
                    <div>
                      <p className="font-medium text-slate-900">{loan.bookTitle}</p>
                      <p className="text-sm text-slate-600">Due: {loan.dueDate}</p>
                    </div>
                    <Button variant="outline" size="sm" className="text-indigo-600 border-indigo-600">
                      Check‑in
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Reservations Tab */}
        {canViewReservations && activeTab === "reservations" && (
          <div role="tabpanel" className="space-y-4">
            {loading ? (
              <div className="animate-pulse space-y-2">
                <div className="h-6 bg-slate-200 rounded w-3/4" />
              </div>
            ) : reservations.length === 0 ? (
              <p className="text-sm text-slate-600">No pending reservations.</p>
            ) : (
              <div className="space-y-2">
                {reservations.map((res) => (
                  <Card key={res.id} className="bg-white border-slate-200/80 shadow-xs flex items-center justify-between p-4">
                    <div>
                      <p className="font-medium text-slate-900">{res.bookTitle}</p>
                      <p className="text-sm text-slate-600">Requested by {res.requester}</p>
                    </div>
                    <Button variant="outline" size="sm" className="text-indigo-600 border-indigo-600">
                      Cancel
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Reports Tab */}
        {canViewReports && activeTab === "reports" && (
          <div role="tabpanel" className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Example analytics cards – max 3 data points per card */}
            <Card className="bg-white border-slate-200/80 shadow-xs p-4">
              <CardHeader>
                <CardTitle className="text-indigo-600 text-sm">Total Books</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-slate-900">{books.length}</p>
              </CardContent>
            </Card>
            <Card className="bg-white border-slate-200/80 shadow-xs p-4">
              <CardHeader>
                <CardTitle className="text-indigo-600 text-sm">Active Loans</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-slate-900">{loans.length}</p>
              </CardContent>
            </Card>
            <Card className="bg-white border-slate-200/80 shadow-xs p-4">
              <CardHeader>
                <CardTitle className="text-indigo-600 text-sm">Overdue</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-slate-900">0</p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
