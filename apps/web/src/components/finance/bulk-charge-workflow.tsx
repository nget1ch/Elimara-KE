import { useState } from "react";
import { AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { useAuth } from "@/app/auth-provider";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSchoolList } from "@/lib/api/school-data";
import { formatKes } from "@/lib/finance-format";

type FeeStructure = {
  id: string;
  name: string;
  status: "ACTIVE" | "INACTIVE";
  items: Array<{ id: string; name: string; amount: string }>;
};

type Student = {
  studentId: string;
  admissionNumber: string;
  studentGivenName: string;
  studentFamilyName: string;
};

type BulkChargeResult = {
  studentId: string;
  success: boolean;
  error?: string;
};

type WorkflowStep = "select-structure" | "select-students" | "preview" | "results";

export function BulkChargeWorkflow() {
  const { school } = useAuth();
  const permissions = new Set(school?.permissions ?? []);
  const canPostCharges = permissions.has("finance.charges.post");

  if (!canPostCharges) {
    return (
      <UnauthorizedState
        title="Bulk posting unavailable"
        description="You do not have the finance.charges.post permission."
      />
    );
  }

  const [step, setStep] = useState<WorkflowStep>("select-structure");
  const [selectedStructure, setSelectedStructure] = useState<FeeStructure | null>(null);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [results, setResults] = useState<BulkChargeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const structures = useSchoolList<FeeStructure>(
    "/finance/fee-structures",
    { limit: 100, offset: 0 },
    { enabled: true },
  );

  const accounts = useSchoolList<Student>(
    "/finance/accounts",
    { limit: 500, offset: 0 },
    { enabled: true },
  );

  const activeStructures = (structures.data?.data ?? []).filter((s) => s.status === "ACTIVE");
  const studentsList = accounts.data?.data ?? [];

  const totalChargeAmount = selectedStructure
    ? selectedStructure.items.reduce((sum, item) => {
        const amount = parseFloat(item.amount);
        return sum + amount;
      }, 0)
    : 0;

  const handlePostCharges = async () => {
    if (!selectedStructure || selectedStudents.length === 0) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/v1/schools/${school?.id}/finance/bulk-charges`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": (document.querySelector('meta[name="csrf-token"]') as HTMLMetaElement)?.content || "",
          },
          body: JSON.stringify({
            feeStructureId: selectedStructure.id,
            studentIds: selectedStudents,
          }),
        },
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "Failed to post charges");
      }

      const data = await response.json();
      setResults(data.data.results);
      setStep("results");
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const toggleStudent = (studentId: string) => {
    setSelectedStudents((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId],
    );
  };

  const handleNext = () => {
    if (step === "select-structure" && selectedStructure) {
      setStep("select-students");
    } else if (step === "select-students" && selectedStudents.length > 0) {
      setStep("preview");
    }
  };

  const handleBack = () => {
    if (step === "select-students") {
      setStep("select-structure");
    } else if (step === "preview") {
      setStep("select-students");
    }
  };

  const handleReset = () => {
    setStep("select-structure");
    setSelectedStructure(null);
    setSelectedStudents([]);
    setResults([]);
    setError(null);
  };

  return (
    <div className="space-y-6">
      {step === "select-structure" && (
        <StructureSelection
          structures={activeStructures}
          isPending={structures.isPending}
          error={structures.error}
          selected={selectedStructure}
          onSelect={setSelectedStructure}
          onNext={handleNext}
        />
      )}

      {step === "select-students" && (
        <StudentSelection
          students={studentsList}
          isPending={accounts.isPending}
          error={accounts.error}
          selected={selectedStudents}
          onToggle={toggleStudent}
          onNext={handleNext}
          onBack={handleBack}
        />
      )}

      {step === "preview" && selectedStructure && (
        <BulkChargePreview
          structure={selectedStructure}
          students={studentsList.filter((s) => selectedStudents.includes(s.studentId))}
          totalAmount={totalChargeAmount}
          onConfirm={handlePostCharges}
          onBack={handleBack}
          loading={loading}
          error={error}
        />
      )}

      {step === "results" && (
        <BulkChargeResults
          results={results}
          onReset={handleReset}
        />
      )}
    </div>
  );
}

function StructureSelection({
  structures,
  isPending,
  error,
  selected,
  onSelect,
  onNext,
}: {
  structures: FeeStructure[];
  isPending: boolean;
  error: Error | null;
  selected: FeeStructure | null;
  onSelect: (s: FeeStructure) => void;
  onNext: () => void;
}) {
  if (isPending) return <LoadingState message="Loading fee structures..." />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : "An error occurred"} />;
  if (structures.length === 0)
    return (
      <EmptyState
        title="No fee structures"
        description="No active fee structures found"
      />
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Select Fee Structure</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          {structures.map((struct) => (
            <div
              key={struct.id}
              onClick={() => onSelect(struct)}
              className={`p-4 border rounded-lg cursor-pointer transition ${
                selected?.id === struct.id
                  ? "border-blue-500 bg-blue-50"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="font-medium">{struct.name}</div>
              <div className="text-sm text-gray-600">
                {struct.items.length} items • Total:{" "}
                {formatKes(struct.items.reduce((sum, i) => sum + parseFloat(i.amount), 0).toString())}
              </div>
            </div>
          ))}
        </div>
        <Button onClick={onNext} disabled={!selected} className="w-full">
          Next
        </Button>
      </CardContent>
    </Card>
  );
}

function StudentSelection({
  students,
  isPending,
  error,
  selected,
  onToggle,
  onNext,
  onBack,
}: {
  students: Student[];
  isPending: boolean;
  error: Error | null;
  selected: string[];
  onToggle: (id: string) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  if (isPending) return <LoadingState message="Loading students..." />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : "An error occurred"} />;
  if (students.length === 0)
    return (
      <EmptyState title="No students" description="No students found" />
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Select Students ({selected.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-h-96 overflow-y-auto space-y-2">
          {students.map((student) => (
            <label
              key={student.studentId}
              className="flex items-center p-3 border rounded-lg cursor-pointer hover:bg-gray-50"
            >
              <input
                type="checkbox"
                checked={selected.includes(student.studentId)}
                onChange={() => onToggle(student.studentId)}
                className="w-4 h-4"
              />
              <div className="ml-3 flex-1">
                <div className="font-medium">
                  {student.studentGivenName} {student.studentFamilyName}
                </div>
                <div className="text-sm text-gray-600">{student.admissionNumber}</div>
              </div>
            </label>
          ))}
        </div>
        <div className="flex gap-3">
          <Button onClick={onBack} variant="outline" className="flex-1">
            Back
          </Button>
          <Button onClick={onNext} disabled={selected.length === 0} className="flex-1">
            Next
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function BulkChargePreview({
  structure,
  students,
  totalAmount,
  onConfirm,
  onBack,
  loading,
  error,
}: {
  structure: FeeStructure;
  students: Student[];
  totalAmount: number;
  onConfirm: () => void;
  onBack: () => void;
  loading: boolean;
  error: string | null;
}) {
  const grandTotal = totalAmount * students.length;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Review Charges</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="text-sm font-medium">Fee Structure</label>
            <div className="text-lg font-semibold">{structure.name}</div>
          </div>

          <div>
            <label className="text-sm font-medium">Students ({students.length})</label>
            <div className="mt-2 max-h-48 overflow-y-auto space-y-1">
              {students.map((s) => (
                <div key={s.studentId} className="text-sm">
                  {s.studentGivenName} {s.studentFamilyName} ({s.admissionNumber})
                </div>
              ))}
            </div>
          </div>

          <div className="border-t pt-4">
            <div className="text-sm text-gray-600">Per-student charge: {formatKes(totalAmount.toString())}</div>
            <div className="text-lg font-bold mt-2">
              Total: {formatKes(grandTotal.toString())} ({students.length} × {structure.name})
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0" />
              <div className="text-sm text-red-700">{error}</div>
            </div>
          )}

          <div className="flex gap-3">
            <Button onClick={onBack} variant="outline" className="flex-1" disabled={loading}>
              Back
            </Button>
            <Button onClick={onConfirm} className="flex-1" disabled={loading}>
              {loading ? "Posting..." : "Confirm and Post"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function BulkChargeResults({
  results,
  onReset,
}: {
  results: BulkChargeResult[];
  onReset: () => void;
}) {
  const successful = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Posting Results</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
            <CheckCircle2 className="h-8 w-8 text-green-600 mx-auto mb-2" />
            <div className="text-2xl font-bold text-green-900">{successful}</div>
            <div className="text-sm text-green-700">Successful</div>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
            <XCircle className="h-8 w-8 text-red-600 mx-auto mb-2" />
            <div className="text-2xl font-bold text-red-900">{failed}</div>
            <div className="text-sm text-red-700">Failed</div>
          </div>
        </div>

        {failed > 0 && (
          <div className="space-y-2">
            <label className="text-sm font-medium">Failures</label>
            <div className="max-h-48 overflow-y-auto space-y-2">
              {results
                .filter((r) => !r.success)
                .map((r) => (
                  <div key={r.studentId} className="bg-red-50 border border-red-200 rounded p-3 text-sm">
                    <div className="font-medium text-red-900">{r.studentId}</div>
                    <div className="text-red-700">{r.error}</div>
                  </div>
                ))}
            </div>
          </div>
        )}

        <Button onClick={onReset} className="w-full">
          Post More Charges
        </Button>
      </CardContent>
    </Card>
  );
}
