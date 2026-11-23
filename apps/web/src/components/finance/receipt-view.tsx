import { Printer, X } from "lucide-react";
import { useAuth } from "@/app/auth-provider";
import { Button } from "@/components/ui/button";
import { formatKes } from "@/lib/finance-format";

type ReceiptRecord = {
  id: string;
  paymentId: string;
  admissionNumber: string;
  studentGivenName: string;
  studentFamilyName: string;
  amount: string;
  method: string;
  reference: string | null;
  receivedAt: string;
  issuedAt: string;
};

export function ReceiptView({
  receipt,
  onClose,
}: {
  receipt: ReceiptRecord;
  onClose: () => void;
}) {
  const { school } = useAuth();

  const printDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const receivedDate = new Date(receipt.receivedAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const issuedDate = new Date(receipt.issuedAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/50 p-4">
      <div className="mx-auto flex max-h-full max-w-2xl flex-col bg-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Payment receipt</h2>
          <div className="flex gap-2">
            <Button
              onClick={() => window.print()}
              size="sm"
              type="button"
              variant="outline"
            >
              <Printer className="h-4 w-4" />
              Print
            </Button>
            <Button
              onClick={onClose}
              size="sm"
              type="button"
              variant="ghost"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Receipt content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:p-0 print:overflow-visible">
          <div className="mx-auto max-w-2xl space-y-6 print:space-y-4">
            {/* School header */}
            <div className="border-b pb-4 text-center print:pb-3">
              <h1 className="text-2xl font-bold print:text-xl">{school?.name ?? "School"}</h1>
              <p className="text-sm text-muted-foreground">Official Fee Payment Receipt</p>
            </div>

            {/* Receipt metadata */}
            <div className="grid grid-cols-2 gap-4 text-sm print:gap-3 print:text-xs">
              <div>
                <p className="font-medium text-muted-foreground">Receipt number</p>
                <p className="font-mono">{receipt.id}</p>
              </div>
              <div>
                <p className="font-medium text-muted-foreground">Payment ID</p>
                <p className="font-mono">{receipt.paymentId}</p>
              </div>
              <div>
                <p className="font-medium text-muted-foreground">Date received</p>
                <p>{receivedDate}</p>
              </div>
              <div>
                <p className="font-medium text-muted-foreground">Date issued</p>
                <p>{issuedDate}</p>
              </div>
            </div>

            {/* Student details */}
            <div className="border-y py-4 print:py-3">
              <h3 className="mb-2 text-sm font-semibold">Student information</h3>
              <div className="grid grid-cols-2 gap-4 text-sm print:gap-3 print:text-xs">
                <div>
                  <p className="font-medium text-muted-foreground">Admission number</p>
                  <p className="font-medium">{receipt.admissionNumber}</p>
                </div>
                <div>
                  <p className="font-medium text-muted-foreground">Student name</p>
                  <p className="font-medium">
                    {receipt.studentGivenName} {receipt.studentFamilyName}
                  </p>
                </div>
              </div>
            </div>

            {/* Payment details */}
            <div className="space-y-3 border-y py-4 print:py-3">
              <h3 className="text-sm font-semibold">Payment details</h3>
              <div className="space-y-2 text-sm print:text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount received</span>
                  <span className="font-mono font-semibold">{formatKes(receipt.amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Payment method</span>
                  <span className="font-medium">{receipt.method}</span>
                </div>
                {receipt.reference && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Payment reference</span>
                    <span className="font-mono">{receipt.reference}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="space-y-2 border-t pt-4 text-center text-xs text-muted-foreground print:pt-3">
              <p>This is an official receipt issued by {school?.name ?? "the school"}.</p>
              <p>Keep this receipt for your records.</p>
              <p className="pt-2 print:hidden">Printed on {printDate}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Print styles */}
      <style>{`
        @media print {
          body {
            margin: 0;
            padding: 0;
            background: white;
          }
          .fixed {
            position: static;
            background: white !important;
          }
          button {
            display: none;
          }
          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
