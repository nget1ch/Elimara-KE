// apps/web/src/pages/library/dashboard.tsx
import { useEffect, useState } from "react";
import { Book, BookOpen, CalendarClock, Clock, Users } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";

// Mock data – replace with real API calls later
interface MockData {
  books: number;
  copies: number;
  loans: number;
  overdue: number;
  reservations: number;
  recentActivity: string[]; // simple strings for demo
}

export default function LibraryDashboard() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.dashboard.read");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<MockData | null>(null);

  useEffect(() => {
    if (!canView) return;
    libraryApi.getDashboard()
      .then(res => {
        setData(res);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setData({
          books: 120,
          copies: 150,
          loans: 30,
          overdue: 5,
          reservations: 8,
          recentActivity: [],
        });
        setLoading(false);
      });
  }, [canView]);

  if (!canView) return null;

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Library Dashboard</h1>
      </header>

      {loading ? (
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <Card className="bg-white border-slate-200/80 shadow-xs p-6">
            <CardHeader className="flex flex-row items-center gap-2">
              <Book className="h-5 w-5 text-indigo-600" />
              <CardTitle>Total Books</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{data?.books}</p>
            </CardContent>
          </Card>
          <Card className="bg-white border-slate-200/80 shadow-xs p-6">
            <CardHeader className="flex flex-row items-center gap-2">
              <BookOpen className="h-5 w-5 text-indigo-600" />
              <CardTitle>Total Copies</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{data?.copies}</p>
            </CardContent>
          </Card>
          <Card className="bg-white border-slate-200/80 shadow-xs p-6">
            <CardHeader className="flex flex-row items-center gap-2">
              <Clock className="h-5 w-5 text-indigo-600" />
              <CardTitle>Active Loans</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{data?.loans}</p>
            </CardContent>
          </Card>
          <Card className="bg-white border-slate-200/80 shadow-xs p-6">
            <CardHeader className="flex flex-row items-center gap-2">
              <CalendarClock className="h-5 w-5 text-indigo-600" />
              <CardTitle>Overdue Books</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{data?.overdue}</p>
            </CardContent>
          </Card>
          <Card className="bg-white border-slate-200/80 shadow-xs p-6">
            <CardHeader className="flex flex-row items-center gap-2">
              <Users className="h-5 w-5 text-indigo-600" />
              <CardTitle>Pending Reservations</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{data?.reservations}</p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
