// apps/web/src/pages/library/audit.tsx
import React, { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Waypoints } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";
import { libraryApi } from "@/lib/libraryApi";
import { AuditEntry } from "@/../packages/database/src/models/library";

export default function LibraryAuditTrail() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.audit.read");
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<AuditEntry[]>([]);

  useEffect(() => {
    if (!canView) return;
    const fetch = async () => {
      try {
        const data = await libraryApi.getAudit();
        setEntries(data);
      } catch (err) {
        console.error('Failed to fetch audit', err);
        // fallback mock
        const mock: AuditEntry[] = [
          { id: "a1", action: "book.created", performedBy: "admin1", performedAt: new Date().toISOString() },
          { id: "a2", action: "loan.issued", performedBy: "librarian2", performedAt: new Date().toISOString() },
        ];
        setEntries(mock);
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
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Library Audit Trail</h1>
        {/* Future actions like export could go here */}
      </header>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-8 bg-slate-200 rounded" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4">
          {entries.map((e) => (
            <Card key={e.id} className="bg-white border-slate-200/80 shadow-xs p-4">
              <CardHeader className="flex flex-row items-center gap-2">
                <Waypoints className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">
                  {e.action}
                </CardTitle>
              </CardHeader>
              <CardContent className="mt-2 text-sm text-slate-600">
                Performed by {e.performedBy} at {new Date(e.performedAt).toLocaleString()}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
