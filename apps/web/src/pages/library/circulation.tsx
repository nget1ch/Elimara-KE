// apps/web/src/pages/library/circulation.tsx
import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";

interface LoanItem {
  id: string;
  bookTitle: string;
  borrowerName: string;
  dueDate: string;
}

export default function LibraryCirculation() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.circulation.read");
  const canEdit = permissions?.includes("library.circulation.manage");
  const [loading, setLoading] = useState(true);
  const [loans, setLoans] = useState<LoanItem[]>([]);

  useEffect(() => {
    if (!canView) return;
    libraryApi.getLoans()
      .then(res => {
        setLoans(
          res.map((loan) => ({
            id: loan.id,
            bookTitle: loan.copyId,
            borrowerName: loan.borrowerId,
            dueDate: loan.dueDate,
          })),
        );
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setLoading(false);
      });
  }, [canView]);

  const handleRenew = (id: string) => {
    // mock renew: extend due date by 7 days
    setLoans((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] } : l
      )
    );
  };

  if (!canView) return null;

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Circulation</h1>
      </header>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded" />
          ))}
        </div>
      ) : loans.length === 0 ? (
        <p className="text-sm text-slate-600">No active loans.</p>
      ) : (
        <div className="grid gap-4">
          {loans.map((loan) => (
            <Card key={loan.id} className="bg-white border-slate-200/80 shadow-xs p-4 flex flex-col">
              <CardHeader className="flex flex-row items-center gap-2">
                <Clock className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">
                  {loan.bookTitle} – {loan.borrowerName}
                </CardTitle>
              </CardHeader>
              <CardContent className="mt-2">
                <p className="text-sm text-slate-600">Due: {loan.dueDate}</p>
                {canEdit && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-indigo-600 border-indigo-600 mt-2"
                    onClick={() => handleRenew(loan.id)}
                  >
                    Renew
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
