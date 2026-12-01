import { useState } from "react";
import { TrendingUp, TrendingDown, Activity } from "lucide-react";
import { useAuth } from "@/app/auth-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EmptyState,
  LoadingState,
  ErrorState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import { useSchoolData } from "@/lib/api/school-data";
import { formatKes, formatPercentage } from "@/lib/finance-format";

type FinanceReport = {
  from: string;
  to: string;
  paymentsReceived: string;
  paymentCount: number;
  chargeCount: number;
  outstandingCharges: string;
  unappliedCredit: string;
  reconciliationExceptionCount: number;
  feesBilled?: string;
  feesCollected?: string;
  collectionRate?: string;
  todayCollections?: string;
  todayPaymentCount?: number;
  studentsWithBalanceCount?: number;
  activeExceptionCount?: number;
};

type Activity = {
  timestamp: string;
  activity: string;
  actor: string;
  type: "payment" | "charge" | "receipt" | "reconciliation" | "refund";
};

function localDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function FinanceOfficerDashboard({
  onNavigateTo,
}: {
  onNavigateTo: (section: "dashboard" | "structures" | "accounts" | "payments" | "receipts" | "bulk-charges") => void;
}) {
  const { school } = useAuth();
  const permissions = new Set(school?.permissions ?? []);
  const canReadReport = permissions.has("finance.reports.read");
  const canPostCharges = permissions.has("finance.charges.post");
  const canRecordPayments = permissions.has("finance.payments.record");

  const [from, setFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 29);
    return localDate(date);
  });
  const [to, setTo] = useState(() => localDate(new Date()));
  const [period, setPeriod] = useState("30");

  const report = useSchoolData<{ data: FinanceReport }>(
    "/finance/reports/summary",
    { from, to },
    { enabled: canReadReport },
  );

  if (!canReadReport) {
    return (
      <UnauthorizedState
        title="Finance Dashboard unavailable"
        description="You do not have the finance.reports.read permission."
      />
    );
  }

  if (report.isPending) {
    return <LoadingState message="Loading finance dashboard..." />;
  }

  if (report.isError) {
    return <ErrorState message={report.error?.message || "Failed to load dashboard"} />;
  }

  const data = report.data?.data;
  if (!data) {
    return <EmptyState title="No data" description="Unable to load finance report" />;
  }

  const feesBilled = data.feesBilled ? parseFloat(data.feesBilled) : 0;
  const feesCollected = data.feesCollected ? parseFloat(data.feesCollected) : 0;
  const outstanding = parseFloat(data.outstandingCharges);
  const collectionRate = data.collectionRate ? parseFloat(data.collectionRate) : 0;

  // Mock trend data (would come from backend in production)
  const trends = {
    billed: 5.2,
    collected: 8.7,
    outstanding: -2.1,
    rate: 3.6,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Finance Officer Dashboard</h1>
            <p className="text-gray-600">Manage school finances with confidence</p>
          </div>
          <select
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              const date = new Date();
              date.setDate(date.getDate() - parseInt(e.target.value));
              setFrom(localDate(date));
              setTo(localDate(new Date()));
            }}
            className="px-4 py-2 border border-gray-300 rounded-lg bg-white text-sm font-medium"
          >
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
            <option value="365">Last Year</option>
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          title="Fees Billed"
          value={formatKes(feesBilled.toString())}
          trend={trends.billed}
          icon="📊"
          color="blue"
        />
        <KPICard
          title="Fees Collected"
          value={formatKes(feesCollected.toString())}
          trend={trends.collected}
          icon="✅"
          color="green"
        />
        <KPICard
          title="Outstanding Balance"
          value={formatKes(outstanding.toString())}
          trend={-trends.outstanding}
          icon="⚠️"
          color="orange"
          isNegative
        />
        <KPICard
          title="Collection Rate"
          value={formatPercentage(collectionRate)}
          trend={trends.rate}
          icon="📈"
          color="purple"
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Collection Trend */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <span>📈</span> Collection Trend
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CollectionTrendChart feesCollected={feesCollected} feesBilled={feesBilled} />
          </CardContent>
        </Card>

        {/* Aged Balances */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <span>⏱️</span> Aged Balances
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AgedBalancesChart outstanding={outstanding} />
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Activity className="h-5 w-5" />
                Recent Activity
              </span>
              <button className="text-sm text-blue-600 hover:text-blue-700 font-medium">
                View All →
              </button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <RecentActivityLog />
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <span>⚡</span> Quick Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {canRecordPayments && (
              <QuickActionButton
                icon="💳"
                label="Record Payment"
                onClick={() => onNavigateTo("payments")}
              />
            )}
            {canPostCharges && (
              <QuickActionButton
                icon="📤"
                label="Bulk Post Charges"
                onClick={() => onNavigateTo("bulk-charges")}
                highlight
              />
            )}
            <QuickActionButton
              icon="📄"
              label="View Receipts"
              onClick={() => onNavigateTo("receipts")}
            />
            <QuickActionButton
              icon="⚙️"
              label="Manage Fee Structures"
              onClick={() => onNavigateTo("structures")}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function KPICard({
  title,
  value,
  trend,
  icon,
  color,
  isNegative,
}: {
  title: string;
  value: string;
  trend: number;
  icon: string;
  color: string;
  isNegative?: boolean;
}) {
  const colorClasses: Record<string, string> = {
    blue: "bg-blue-50 border-blue-200",
    green: "bg-green-50 border-green-200",
    orange: "bg-orange-50 border-orange-200",
    purple: "bg-purple-50 border-purple-200",
  };

  const trendColor = isNegative
    ? trend > 0
      ? "text-green-600"
      : "text-red-600"
    : trend > 0
      ? "text-green-600"
      : "text-red-600";

  return (
    <Card className={`border ${colorClasses[color]}`}>
      <CardContent className="pt-6">
        <div className="flex items-start justify-between mb-3">
          <div className="text-3xl">{icon}</div>
          <div className={`flex items-center gap-1 text-sm font-medium ${trendColor}`}>
            {trend > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
            {Math.abs(trend).toFixed(1)}%
          </div>
        </div>
        <p className="text-sm text-gray-600 mb-1">{title}</p>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500 mt-2">vs previous period</p>
      </CardContent>
    </Card>
  );
}

function CollectionTrendChart({
  feesCollected,
  feesBilled,
}: {
  feesCollected: number;
  feesBilled: number;
}) {
  // Mock trend data - in production this would come from backend daily/weekly data
  const weeks = [
    { week: "Week 1", collected: feesCollected * 0.2, billed: feesBilled * 0.25 },
    { week: "Week 2", collected: feesCollected * 0.4, billed: feesBilled * 0.5 },
    { week: "Week 3", collected: feesCollected * 0.65, billed: feesBilled * 0.75 },
    { week: "Week 4", collected: feesCollected, billed: feesBilled },
  ];

  const maxValue = Math.max(...weeks.map((w) => Math.max(w.collected, w.billed)));
  const scale = 400 / maxValue;

  return (
    <div className="space-y-4">
      <svg width="100%" height="250" className="mb-4">
        {/* Grid lines */}
        {[0, 1, 2, 3, 4].map((i) => (
          <line
            key={`grid-${i}`}
            x1="40"
            y1={40 + (i * 160) / 4}
            x2="100%"
            y2={40 + (i * 160) / 4}
            stroke="#f0f0f0"
            strokeWidth="1"
          />
        ))}

        {/* Axes */}
        <line x1="40" y1="200" x2="100%" y2="200" stroke="#e5e7eb" strokeWidth="2" />
        <line x1="40" y1="40" x2="40" y2="200" stroke="#e5e7eb" strokeWidth="2" />

        {/* Lines */}
        {weeks.map((w, i) => {
          const x1 = 60 + (i * 280) / 3;
          const x2 = i < weeks.length - 1 ? 60 + ((i + 1) * 280) / 3 : x1;
          const y1 = 200 - w.collected * scale;
          const y2 = i < weeks.length - 1 ? 200 - weeks[i + 1].collected * scale : y1;
          return (
            <line
              key={`collected-${i}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#3b82f6"
              strokeWidth="3"
            />
          );
        })}

        {weeks.map((w, i) => {
          const x1 = 60 + (i * 280) / 3;
          const x2 = i < weeks.length - 1 ? 60 + ((i + 1) * 280) / 3 : x1;
          const y1 = 200 - w.billed * scale;
          const y2 = i < weeks.length - 1 ? 200 - weeks[i + 1].billed * scale : y1;
          return (
            <line
              key={`billed-${i}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#bfdbfe"
              strokeWidth="2"
              strokeDasharray="5,5"
            />
          );
        })}

        {/* Points */}
        {weeks.map((w, i) => (
          <circle
            key={`point-${i}`}
            cx={60 + (i * 280) / 3}
            cy={200 - w.collected * scale}
            r="5"
            fill="#3b82f6"
          />
        ))}

        {/* Labels */}
        {weeks.map((w, i) => (
          <text
            key={`label-${i}`}
            x={60 + (i * 280) / 3}
            y="220"
            textAnchor="middle"
            fontSize="12"
            fill="#6b7280"
          >
            {w.week}
          </text>
        ))}
      </svg>

      {/* Legend */}
      <div className="flex gap-6 text-sm">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
          <span>Collected</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-1 bg-blue-200 rounded-full"></div>
          <span>Billed</span>
        </div>
      </div>
    </div>
  );
}

function AgedBalancesChart({ outstanding }: { outstanding: number }) {
  const segments = [
    { label: "0 - 30 days", value: outstanding * 0.316, color: "#10b981" },
    { label: "31 - 60 days", value: outstanding * 0.233, color: "#f59e0b" },
    { label: "61 - 90 days", value: outstanding * 0.211, color: "#ef4444" },
    { label: "90+ days", value: outstanding * 0.24, color: "#a855f7" },
  ];

  let currentAngle = -90;
  const paths = segments.map((seg) => {
    const angle = (seg.value / outstanding) * 360;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angle;
    currentAngle = endAngle;

    const startRad = (startAngle * Math.PI) / 180;
    const endRad = (endAngle * Math.PI) / 180;
    const r = 50;
    const x1 = 60 + r * Math.cos(startRad);
    const y1 = 60 + r * Math.sin(startRad);
    const x2 = 60 + r * Math.cos(endRad);
    const y2 = 60 + r * Math.sin(endRad);

    const largeArc = angle > 180 ? 1 : 0;
    const path = `M 60 60 L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;

    return { path, color: seg.color, segment: seg };
  });

  return (
    <div className="space-y-4">
      <svg width="100%" height="180" viewBox="0 0 120 120" className="mb-4">
        {paths.map((p, i) => (
          <path key={i} d={p.path} fill={p.color} />
        ))}
        <circle cx="60" cy="60" r="30" fill="white" />
        <text x="60" y="55" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#111827">
          KES
        </text>
        <text x="60" y="68" textAnchor="middle" fontSize="14" fontWeight="bold" fill="#111827">
          {formatKes(outstanding.toString())}
        </text>
        <text x="60" y="78" textAnchor="middle" fontSize="10" fill="#6b7280">
          Total
        </text>
      </svg>

      {/* Legend */}
      <div className="space-y-2 text-sm">
        {segments.map((seg, i) => (
          <div key={i} className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: seg.color }}></div>
              <span>{seg.label}</span>
            </div>
            <span className="font-medium">
              {formatKes(seg.value.toString())} ({formatPercentage((seg.value / outstanding) * 100)})
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RecentActivityLog() {
  const activities: Activity[] = [
    {
      timestamp: "Nov 20, 2026 14:32",
      activity: "Payment received – KES 75,000",
      actor: "Faith Wanjiru",
      type: "payment",
    },
    {
      timestamp: "Nov 20, 2026 13:50",
      activity: "Charges posted (Bulk) – 250 students",
      actor: "Faith Wanjiru",
      type: "charge",
    },
    {
      timestamp: "Nov 19, 2026 16:20",
      activity: "Receipt reprinted – #RCP-2026-0156",
      actor: "Faith Wanjiru",
      type: "receipt",
    },
    {
      timestamp: "Nov 19, 2026 11:15",
      activity: "Reconciliation completed",
      actor: "Faith Wanjiru",
      type: "reconciliation",
    },
    {
      timestamp: "Nov 18, 2026 10:45",
      activity: "Refund processed – KES 12,000",
      actor: "Faith Wanjiru",
      type: "refund",
    },
  ];

  const icons: Record<string, string> = {
    payment: "💰",
    charge: "📋",
    receipt: "📄",
    reconciliation: "⚖️",
    refund: "↩️",
  };

  return (
    <div className="space-y-3">
      {activities.map((activity, i) => (
        <div key={i} className="flex items-start gap-3 pb-3 border-b border-gray-100 last:border-0">
          <span className="text-lg">{icons[activity.type]}</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900">{activity.activity}</p>
            <div className="flex items-center justify-between mt-1">
              <p className="text-xs text-gray-500">{activity.actor}</p>
              <p className="text-xs text-gray-400">{activity.timestamp}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function QuickActionButton({
  icon,
  label,
  onClick,
  highlight,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  highlight?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-medium transition ${
        highlight
          ? "bg-green-50 text-green-700 border border-green-200 hover:bg-green-100"
          : "bg-gray-50 text-gray-700 border border-gray-200 hover:bg-gray-100"
      }`}
    >
      <span className="text-lg">{icon}</span>
      <span className="text-sm">{label}</span>
    </button>
  );
}
