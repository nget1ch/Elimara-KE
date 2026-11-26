// apps/web/src/pages/library/policies.tsx
import React, { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Settings2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";

interface PolicyForm {
  borrowingLimit: number;
  loanPeriodDays: number;
  renewalLimit: number;
  reservationHoldDays: number;
}

export default function LibraryPolicies() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.policies.read");
  const canEdit = permissions?.includes("library.policies.manage");
  const [loading, setLoading] = useState(true);
  const [policy, setPolicy] = useState<PolicyForm | null>(null);

  useEffect(() => {
    if (!canView) return;
    const fetch = async () => {
      try {
        const data = await libraryApi.getPolicy();
        setPolicy(data);
      } catch (err) {
        console.error('Failed to fetch policy', err);
        // fallback mock
        const mock: PolicyForm = {
          borrowingLimit: 5,
          loanPeriodDays: 14,
          renewalLimit: 2,
          reservationHoldDays: 3,
        };
        setPolicy(mock);
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, [canView]);

  if (!canView) return null;

  const handleChange = (field: keyof PolicyForm) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = Number(e.target.value);
    setPolicy((prev) => prev ? { ...prev, [field]: value } : prev);
  };

  const handleSave = () => {
    // In real app, send to API. Here we just keep state.
    // Could show toast etc – omitted for brevity.
  };

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Library Policies</h1>
        {canEdit && (
          <Button variant="default" className="text-indigo-600 border-indigo-600" onClick={handleSave}>
            Save Changes
          </Button>
        )}
      </header>

      {loading || !policy ? (
        <div className="animate-pulse space-y-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-10 bg-slate-200 rounded" />
          ))}
        </div>
      ) : (
        <Card className="bg-white border-slate-200/80 shadow-xs p-6 max-w-xl">
          <CardHeader className="flex flex-col space-y-4">
            <div className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-indigo-600" />
              <CardTitle className="text-lg font-medium text-slate-900">Policy Settings</CardTitle>
            </div>
            <div className="grid gap-4">
              <label className="block">
                <span className="text-sm text-slate-600">Borrowing Limit (items)</span>
                <input
                  type="number"
                  value={policy.borrowingLimit}
                  onChange={handleChange("borrowingLimit")}
                  disabled={!canEdit}
                  className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm text-slate-600">Loan Period (days)</span>
                <input
                  type="number"
                  value={policy.loanPeriodDays}
                  onChange={handleChange("loanPeriodDays")}
                  disabled={!canEdit}
                  className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm text-slate-600">Renewal Limit (times)</span>
                <input
                  type="number"
                  value={policy.renewalLimit}
                  onChange={handleChange("renewalLimit")}
                  disabled={!canEdit}
                  className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm text-slate-600">Reservation Hold (days)</span>
                <input
                  type="number"
                  value={policy.reservationHoldDays}
                  onChange={handleChange("reservationHoldDays")}
                  disabled={!canEdit}
                  className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
            </div>
          </CardHeader>
          <CardContent />
        </Card>
      )}
    </div>
  );
}
