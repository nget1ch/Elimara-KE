import { CreditCard, ReceiptText } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type StudentFeeChargePresentation = {
  id: string;
  description: string;
  postedAt: string;
  amount: string;
  outstandingAmount: string;
  currency: string;
};

export type StudentFeePaymentPresentation = {
  id: string;
  receivedAt: string;
  amount: string;
  method: string;
  currency: string;
};

export type StudentFeesPresentation =
  | { state: "unavailable" }
  | {
      state: "available";
      balanceDue: string;
      currency: string;
      charges: readonly StudentFeeChargePresentation[];
      payments: readonly StudentFeePaymentPresentation[];
    };

function FeeHistory({
  charges,
  payments,
}: {
  charges: readonly StudentFeeChargePresentation[];
  payments: readonly StudentFeePaymentPresentation[];
}) {
  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-2">
      <section aria-label="Fee statement" className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">Statement</h3>
        {charges.length === 0 ? (
          <p className="text-sm leading-6 text-muted-foreground">
            No fee statement entries were returned.
          </p>
        ) : (
          <ul className="grid min-w-0 gap-3">
            {charges.map((charge) => (
              <li className="min-w-0 rounded-lg border p-3" key={charge.id}>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1 sm:col-span-2">
                    <dt className="text-xs font-medium text-muted-foreground">Charge</dt>
                    <dd className="break-words text-sm font-medium">{charge.description}</dd>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <dt className="text-xs font-medium text-muted-foreground">Posted</dt>
                    <dd className="break-words text-sm">{charge.postedAt}</dd>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <dt className="text-xs font-medium text-muted-foreground">Amount</dt>
                    <dd className="break-words text-sm">
                      {charge.amount} {charge.currency}
                    </dd>
                  </div>
                  <div className="min-w-0 space-y-1 sm:col-span-2">
                    <dt className="text-xs font-medium text-muted-foreground">Outstanding</dt>
                    <dd className="break-words text-sm">
                      {charge.outstandingAmount} {charge.currency}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Payment history" className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">Payment history</h3>
        {payments.length === 0 ? (
          <p className="text-sm leading-6 text-muted-foreground">
            No payment history entries were returned.
          </p>
        ) : (
          <ul className="grid min-w-0 gap-3">
            {payments.map((payment) => (
              <li className="min-w-0 rounded-lg border p-3" key={payment.id}>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <dt className="text-xs font-medium text-muted-foreground">Received</dt>
                    <dd className="break-words text-sm">{payment.receivedAt}</dd>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <dt className="text-xs font-medium text-muted-foreground">Amount</dt>
                    <dd className="break-words text-sm">
                      {payment.amount} {payment.currency}
                    </dd>
                  </div>
                  <div className="min-w-0 space-y-1 sm:col-span-2">
                    <dt className="text-xs font-medium text-muted-foreground">Method</dt>
                    <dd className="break-words text-sm">{payment.method}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function StudentFeesSection({ fees }: { fees: StudentFeesPresentation }) {
  return (
    <section aria-labelledby="student-fees-heading" className="min-w-0 sm:col-span-2 xl:col-span-3">
      <Card className="h-full shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="student-fees-heading">
            Fees and payments
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Personal balances and financial history appear only when supplied in an approved
            student-scoped response.
          </p>
        </CardHeader>
        <CardContent>
          {fees.state === "unavailable" ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <CreditCard aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Personal fee information unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Student identity and authorization for a personal balance, statement, and payment
                history are not available. School finance records are not shown, and this is not an
                empty account.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <section
                aria-label="Personal fee balance"
                className="flex min-w-0 items-start gap-3 rounded-lg border bg-muted/20 p-4"
              >
                <ReceiptText
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                />
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-medium text-muted-foreground">Balance due</h3>
                  <p className="break-words text-xl font-semibold">
                    {fees.balanceDue} {fees.currency}
                  </p>
                </div>
              </section>
              <FeeHistory charges={fees.charges} payments={fees.payments} />
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
