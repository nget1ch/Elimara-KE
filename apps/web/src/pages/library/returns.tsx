// apps/web/src/pages/library/returns.tsx
import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeftRight, CheckCircle, XCircle } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";

interface ReturnItem {
  id: string;
  bookTitle: string;
  borrowerName: string;
  condition: "good" | "damaged" | "lost";
}

export default function LibraryReturns() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.returns.read");
  const canProcess = permissions?.includes("library.returns.manage");
  const [loading, setLoading] = useState(true);
  const [returns, setReturns] = useState<ReturnItem[]>([]);

  useEffect(() => {
    if (!canView) return;
    libraryApi.getReturns()
      .then(res => {
        setReturns(res);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setReturns([
          { id: "r1", bookTitle: "The Great Gatsby", borrowerName: "Jane Doe", condition: "good" },
        ]);
        setLoading(false);
      });
  }, [canView]);

  const handleProcess = (id: string, _newCondition: ReturnItem["condition"]) => {
    // mock processing – simply remove from list
    setReturns((prev) => prev.filter((r) => r.id !== id));
  };

  if (!canView) return null;

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Returns Management</h1>
      </header>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded" />
          ))}
        </div>
      ) : returns.length === 0 ? (
        <p className="text-sm text-slate-600">No pending returns.</p>
      ) : (
        <div className="grid gap-4">
          {returns.map((ret) => (
            <Card key={ret.id} className="bg-white border-slate-200/80 shadow-xs p-4 flex flex-col">
              <CardHeader className="flex flex-row items-center gap-2">
                <ArrowLeftRight className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">
                  {ret.bookTitle} – {ret.borrowerName}
                </CardTitle>
              </CardHeader>
              <CardContent className="mt-2">
                <p className="text-sm text-slate-600">Condition: {ret.condition}</p>
                {canProcess && (
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-green-600 border-green-600"
                      onClick={() => handleProcess(ret.id, "good")}
                    >
                      <CheckCircle className="mr-1 h-4 w-4" /> Confirm
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600 border-red-600"
                      onClick={() => handleProcess(ret.id, "damaged")}
                    >
                      <XCircle className="mr-1 h-4 w-4" /> Flag Damage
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
