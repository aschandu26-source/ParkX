import { CreditCard, Receipt } from 'lucide-react';
import { PaymentRecord } from '../data/parkingData';

interface PaymentsPanelProps {
  payments: PaymentRecord[];
  onRefresh: () => void;
}

export function PaymentsPanel({ payments, onRefresh }: PaymentsPanelProps) {
  const totalPaid = payments
    .filter((p) => p.status === 'Paid')
    .reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-y-auto bg-[#07080B] p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#60A5FA]">
            SIMULATED PAYMENT LEDGER
          </p>
          <h1 className="mt-0.5 text-lg font-semibold text-white">
            Parking Payments & Receipts
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-white/10 bg-[#0D1119] px-4 py-2 text-xs">
            <span className="text-white/55">Settled Total </span>
            <span className="font-mono-tabular ml-1.5 font-semibold text-[#A3E635]">
              ${totalPaid.toFixed(2)}
            </span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.12]"
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-white/10 bg-[#0D1119] p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white/80">
          <Receipt className="h-4 w-4 text-[#60A5FA]" />
          Transactions ({payments.length})
        </div>

        {payments.length === 0 ? (
          <p className="py-10 text-center text-xs text-white/50">
            No simulated payment transactions recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-semibold tracking-wider text-white/50">
                  <th className="pb-3 pr-4">PAYMENT ID</th>
                  <th className="pb-3 pr-4">BOOKING</th>
                  <th className="pb-3 pr-4">DRIVER</th>
                  <th className="pb-3 pr-4">METHOD</th>
                  <th className="pb-3 pr-4">AMOUNT</th>
                  <th className="pb-3 pr-4">STATUS</th>
                  <th className="pb-3">TIMESTAMP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {payments.map((payment) => (
                  <tr key={payment.id} className="text-white/85">
                    <td className="font-mono-tabular py-3 pr-4 font-semibold text-white">
                      {payment.id}
                    </td>
                    <td className="font-mono-tabular py-3 pr-4 text-[#60A5FA]">
                      {payment.reservationId}
                    </td>
                    <td className="py-3 pr-4">{payment.customerName}</td>
                    <td className="py-3 pr-4 text-white/70">
                      <span className="inline-flex items-center gap-1.5">
                        <CreditCard className="h-3.5 w-3.5 text-white/45" />
                        {payment.method}
                      </span>
                    </td>
                    <td className="font-mono-tabular py-3 pr-4 font-semibold text-white">
                      ${payment.amount.toFixed(2)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`font-medium ${
                          payment.status === 'Paid'
                            ? 'text-[#A3E635]'
                            : 'text-amber-300'
                        }`}
                      >
                        {payment.status}
                      </span>
                    </td>
                    <td className="font-mono-tabular py-3 text-white/55">
                      {new Date(payment.paidAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
