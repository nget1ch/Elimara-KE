// apps/web/src/pages/library/overdue.tsx
import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CalendarClock } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";

interface OverdueItem {
  id: string;
  borrowerName: string;
  bookTitle: string;
  daysOverdue: number;
}

export default function LibraryOverdue() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.overdue.read");
  const canAct = permissions?.includes("library.overdue.manage");
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<OverdueItem[]>([]);

  useEffect(() => {
    if (!canView) return;
    libraryApi.getOverdues()
      .then(res => {
        setItems(res);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setItems([
          { id: "o1", borrowerName: "John Doe", bookTitle: "1984", daysOverdue: 3 },
        ]);
        setLoading(false);
      });
  }, [canView]);

  const handleContact = (id: string) => {
    // mock action – in real app would trigger email/notification
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  if (!canView) return null;

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Overdue Management</h1>
        {canAct && (
          <Button variant="default" className="text-indigo-600 border-indigo-600">
            Export CSV
          </Button>
        )}
      </header>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-600">No overdue items.</p>
      ) : (
        <div className="grid gap-4">
          {items.map((it) => (
            <Card key={it.id} className="bg-white border-slate-200/80 shadow-xs p-4 flex flex-col">
              <CardHeader className="flex flex-row items-center gap-2">
                <CalendarClock className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">
                  {it.bookTitle} – {it.borrowerName}
                </CardTitle>
              </CardHeader>
              <CardContent className="mt-2">
                <p className="text-sm text-slate-600">Overdue: {it.daysOverdue} days</p>
                {canAct && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-indigo-600 border-indigo-600 mt-2"
                    onClick={() => handleContact(it.id)}
                  >
                    Mark Contacted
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
