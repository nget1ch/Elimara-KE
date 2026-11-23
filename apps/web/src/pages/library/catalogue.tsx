// apps/web/src/pages/library/catalogue.tsx
import React, { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { BookOpen, Search } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { libraryApi } from "@/lib/libraryApi";

interface BookItem {
  id: string;
  title: string;
  author: string;
  isbn?: string;
  categories?: string[];
}

export default function LibraryCatalogue() {
  const { permissions } = useAuth();
  const canView = permissions?.includes("library.catalogue.read");
  const canEdit = permissions?.includes("library.catalogue.manage");
  const [loading, setLoading] = useState(true);
  const [books, setBooks] = useState<BookItem[]>([]);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!canView) return;
    libraryApi.getBooks()
      .then(res => {
        setBooks(res.data as unknown as BookItem[]);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setLoading(false);
      });
  }, [canView]);

  if (!canView) return null;

  const filtered = books.filter((b) =>
    b.title.toLowerCase().includes(filter.toLowerCase()) ||
    b.author.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Book Catalogue</h1>
        {canEdit && (
          <Button variant="primary" className="text-indigo-600 border-indigo-600">
            Add New Book
          </Button>
        )}
      </header>

      <div className="mb-6 flex items-center gap-2">
        <Input
          placeholder="Search by title or author"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="flex-1"
        />
        <Search className="h-5 w-5 text-slate-400" />
      </div>

      {loading ? (
        <div className="animate-pulse space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-200 rounded" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-slate-600">No books match your search.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((book) => (
            <Card key={book.id} className="bg-white border-slate-200/80 shadow-xs p-4">
              <CardHeader className="flex flex-row items-center gap-2">
                <BookOpen className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-sm font-medium text-slate-900">
                  {book.title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-slate-600">by {book.author}</p>
                {book.isbn && <p className="text-xs text-slate-500 mt-1">ISBN: {book.isbn}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
