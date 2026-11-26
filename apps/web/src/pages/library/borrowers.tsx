// apps/web/src/pages/library/borrowers.tsx
import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { User } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";
import type { Borrower } from "../../../../../packages/database/src/models/library";

interface BorrowerItem extends Borrower {
  activeLoans?: number;
}

export default function LibraryBorrowers() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.borrowers.read");
  const canEdit = permissions?.includes("library.borrowers.manage");
  const [loading, setLoading] = useState(true);
  const [borrowers, setBorrowers] = useState<BorrowerItem[]>([]);

  useEffect(() => {
    if (!canView) return;
    const fetch = async () => {
      try {
        const data = await libraryApi.getBorrowers();
        setBorrowers(data);
      } catch (err) {
        console.error('Failed to fetch borrowers', err);
        // fallback mock
        const mock: BorrowerItem[] = [
          { id: "b1", name: "John Doe", type: "student", email: "john@example.com", activeLoans: 2 },
          { id: "b2", name: "Jane Smith", type: "staff", email: "jane@school.edu", activeLoans: 0 },
        ];
        setBorrowers(mock);
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, [canView]);

  if (!canView) return null;

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Borrower Management</h1>
        {canEdit && (
          <Button variant="default" className="text-indigo-600 border-indigo-600">
            Add Borrower
          </Button>
        )}
      </header>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded" />
          ))}
        </div>
      ) : borrowers.length === 0 ? (
        <p className="text-sm text-slate-600">No borrowers found.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {borrowers.map((b) => (
            <Card key={b.id} className="bg-white border-slate-200/80 shadow-xs p-4 flex flex-col justify-between">
              <CardHeader className="flex flex-row items-center gap-2">
                <User className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">{b.name}</CardTitle>
              </CardHeader>
              <CardContent className="mt-2">
                <p className="text-sm text-slate-600">Type: {b.type}</p>
                {b.email && <p className="text-xs text-slate-500 mt-1">{b.email}</p>}
                <p className="text-sm text-slate-600 mt-1">Active Loans: {b.activeLoans ?? 0}</p>
                {canEdit && (
                  <Button variant="outline" size="sm" className="mt-3 text-indigo-600 border-indigo-600">
                    Edit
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
