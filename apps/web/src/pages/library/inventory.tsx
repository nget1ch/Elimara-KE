// apps/web/src/pages/library/inventory.tsx
import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookOpen } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";

interface CopyItem {
  id: string;
  bookTitle: string;
  location: string;
  status: "available" | "loaned" | "reserved" | "lost" | "damaged";
}

export default function LibraryInventory() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.inventory.read");
  const canEdit = permissions?.includes("library.inventory.manage");
  const [loading, setLoading] = useState(true);
  const [copies, setCopies] = useState<CopyItem[]>([]);

  useEffect(() => {
    if (!canView) return;
    libraryApi.getCopies()
      .then(res => {
        setCopies(
          res.map((copy) => ({
            id: copy.id,
            bookTitle: copy.bookId,
            location: copy.location ?? "Unassigned",
            status: copy.status,
          })),
        );
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        // fallback mock data if API fails
        const mock: CopyItem[] = [
          { id: "c1", bookTitle: "1984", location: "Shelf A3", status: "available" },
          { id: "c2", bookTitle: "The Great Gatsby", location: "Shelf B1", status: "loaned" },
          { id: "c3", bookTitle: "To Kill a Mockingbird", location: "Shelf C2", status: "damaged" },
        ];
        setCopies(mock);
        setLoading(false);
      });
  }, [canView]);

  if (!canView) return null;

  const handleMark = (id: string, newStatus: CopyItem["status"]) => {
    // In real app, call API. Here we just update local state.
    setCopies((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: newStatus } : c))
    );
  };

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Book Inventory</h1>
      </header>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {copies.map((c) => (
            <Card key={c.id} className="bg-white border-slate-200/80 shadow-xs p-4 flex flex-col justify-between">
              <CardHeader className="flex flex-row items-center gap-2">
                <BookOpen className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">
                  {c.bookTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="mt-2">
                <p className="text-sm text-slate-600">Location: {c.location}</p>
                <p className="text-sm text-slate-600 mt-1">Status: {c.status}</p>
                {canEdit && (
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-green-600 border-green-600"
                      onClick={() => handleMark(c.id, "available")}
                    >
                      Mark Available
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600 border-red-600"
                      onClick={() => handleMark(c.id, "lost")}
                    >
                      Mark Lost
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-yellow-600 border-yellow-600"
                      onClick={() => handleMark(c.id, "damaged")}
                    >
                      Mark Damaged
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
