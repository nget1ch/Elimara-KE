import { CreditCard, ReceiptText } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type ParentChildFeeCharge = {
  key: string;
  description: string;
  postedAt: string;
  amount: string;
  outstandingAmount: string;
  currency: string;
};

export type ParentChildFeePayment = {
  key: string;
  receivedAt: string;
  amount: string;
  method: string;
  currency: string;
};

export type ParentChildFeesData = {
  childKey: string;
  childName: string;
  fees:
    | { state: "unavailable" }
    | {
        state: "available";
        balanceDue: string;
        currency: string;
        charges: readonly ParentChildFeeCharge[];
        payments: readonly ParentChildFeePayment[];
      };
};

function ChildFeesCard({ child }: { child: ParentChildFeesData }) {
  return (
    <article aria-label={`${child.childName} fees`} className="min-w-0 rounded-lg border p-4">
      <h3 className="break-words font-semibold">{child.childName}</h3>
      {child.fees.state === "unavailable" ? (
        <div className="mt-3 rounded-md border border-dashed p-4">
          <h4 className="text-sm font-medium">Fee information unavailable</h4>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            A balance, statement, and payment history are unavailable without an authorized
            guardian-linked finance response for this child. School-wide finance records are not
            shown; this is not an empty account.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <section
            aria-label={`${child.childName} fee balance`}
            className="flex min-w-0 items-start gap-3 rounded-md bg-muted/30 p-3"
          >
            <ReceiptText
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0">
              <h4 className="text-sm font-medium text-muted-foreground">Balance due</h4>
              <p className="break-words text-lg font-semibold">
                {child.fees.balanceDue} {child.fees.currency}
              </p>
            </div>
          </section>
          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            <section aria-label={`${child.childName} fee statement`} className="min-w-0">
              <h4 className="text-sm font-semibold">Statement and charges</h4>
              {child.fees.charges.length === 0 ? (
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  The authorized response contained no statement entries.
                </p>
              ) : (
                <ul className="mt-2 grid min-w-0 gap-2">
                  {child.fees.charges.map((charge) => (
                    <li className="min-w-0 rounded-md border p-3" key={charge.key}>
                      <dl className="grid gap-2 sm:grid-cols-2">
                        <div className="min-w-0 sm:col-span-2">
                          <dt className="text-xs font-medium text-muted-foreground">Charge</dt>
                          <dd className="break-words text-sm font-medium">{charge.description}</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Posted</dt>
                          <dd className="break-words text-sm">{charge.postedAt}</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Amount</dt>
                          <dd className="break-words text-sm">
                            {charge.amount} {charge.currency}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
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
            <section aria-label={`${child.childName} payment history`} className="min-w-0">
              <h4 className="text-sm font-semibold">Payment history</h4>
              {child.fees.payments.length === 0 ? (
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  The authorized response contained no payment history entries.
                </p>
              ) : (
                <ul className="mt-2 grid min-w-0 gap-2">
                  {child.fees.payments.map((payment) => (
                    <li className="min-w-0 rounded-md border p-3" key={payment.key}>
                      <dl className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Received</dt>
                          <dd className="break-words text-sm">{payment.receivedAt}</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Amount</dt>
                          <dd className="break-words text-sm">
                            {payment.amount} {payment.currency}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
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
        </div>
      )}
    </article>
  );
}

export function ParentChildFeesSection({
  linkedChildren,
}: {
  linkedChildren: readonly ParentChildFeesData[] | null;
}) {
  return (
    <section aria-labelledby="parent-child-fees-heading" className="min-w-0">
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="parent-child-fees-heading">
            Child fees and payment history
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Financial details are shown only when supplied in an authorized response associated with
            a linked child. Payment actions are not available here.
          </p>
        </CardHeader>
        <CardContent>
          {linkedChildren === null ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <CreditCard aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Child fee information unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Guardian identity, child relationships, and guardian-scoped financial access are not
                available. No school-wide accounts are shown, and this is not an empty account.
              </p>
            </div>
          ) : linkedChildren.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm leading-6 text-muted-foreground sm:p-5">
              The authorized guardian-linked query returned no children with fee information to
              display.
            </p>
          ) : (
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              {linkedChildren.map((child) => (
                <ChildFeesCard child={child} key={child.childKey} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
