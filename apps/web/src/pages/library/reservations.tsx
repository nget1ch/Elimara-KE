// apps/web/src/pages/library/reservations.tsx
import React, { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Users, CheckCircle, XCircle } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

interface ReservationItem {
  id: string;
  bookTitle: string;
  requesterName: string;
  status: "pending" | "approved" | "rejected";
}

export default function LibraryReservations() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.reservations.read");
  const canManage = permissions?.includes("library.reservations.manage");
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ReservationItem[]>([]);

  useEffect(() => {
    if (!canView) return;
    const fetch = async () => {
      const mock: ReservationItem[] = [
        { id: "res1", bookTitle: "1984", requesterName: "Alice", status: "pending" },
        { id: "res2", bookTitle: "The Great Gatsby", requesterName: "Bob", status: "approved" },
      ];
      setItems(mock);
      setLoading(false);
    };
    fetch();
  }, [canView]);

  const handleDecision = (id: string, newStatus: ReservationItem["status"]) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, status: newStatus } : it))
    );
  };

  if (!canView) return null;

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reservations</h1>
      </header>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-600">No reservations pending.</p>
      ) : (
        <div className="grid gap-4">
          {items.map((it) => (
            <Card key={it.id} className="bg-white border-slate-200/80 shadow-xs p-4 flex flex-col">
              <CardHeader className="flex flex-row items-center gap-2">
                <Users className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">
                  {it.bookTitle} – {it.requesterName}
                </CardTitle>
              </CardHeader>
              <CardContent className="mt-2">
                <p className="text-sm text-slate-600">Status: {it.status}</p>
                {canManage && it.status === "pending" && (
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-green-600 border-green-600"
                      onClick={() => handleDecision(it.id, "approved")}
                    >
                      <CheckCircle className="mr-1 h-4 w-4" /> Approve
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600 border-red-600"
                      onClick={() => handleDecision(it.id, "rejected")}
                    >
                      <XCircle className="mr-1 h-4 w-4" /> Reject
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
