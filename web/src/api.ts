export type Book = {
  id: string;
  title: string;
  description: string;
  category: string;
  filename: string;
  path: string;
  sizeBytes: number;
  viewerURL: string;
  contentURL: string;
};

export type MapItem = {
  id: string;
  title: string;
  description: string;
  filename: string;
  path: string;
  sizeBytes: number;
  tilesURL: string;
  center: [number, number];
  zoom: number;
  bounds: [number, number, number, number];
};

export type Health = {
  ok: boolean;
  name: string;
  bind: string;
  url: string;
  kiwix: boolean;
  books: number;
  maps: number;
  offline: boolean;
};

export type MediaItem = {
  id: string;
  title: string;
  creator?: string;
  year?: string;
  collection?: string;
  kind: "music" | "movie" | "television" | "sheet-music" | "literature";
  filename: string;
  path: string;
  sizeBytes: number;
  mediaURL: string;
  source?: string;
  rights?: string;
};

export type MediaGroup = {
  id: string;
  title: string;
  kind: MediaItem["kind"];
  description: string;
  sizeBytes: number;
  items: MediaItem[];
};

export type SearchHit = {
  title: string;
  bookId: string;
  bookTitle: string;
  path: string;
  kind: "title" | "search" | "media" | "tool" | "game";
  viewerURL: string;
  contentURL: string;
};

async function readJSON<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return (await res.json()) as T;
}

export async function getHealth(): Promise<Health> {
  return readJSON<Health>(await fetch("/api/health"));
}

export async function getLibrary(): Promise<{ books: Book[]; maps: MapItem[]; media: MediaGroup[] }> {
  const data = await readJSON<{ books: Book[]; maps: MapItem[]; media: MediaGroup[] }>(
    await fetch("/api/library"),
  );
  return { books: data.books ?? [], maps: data.maps ?? [], media: data.media ?? [] };
}

export async function searchLibrary(q: string, book?: string): Promise<SearchHit[]> {
  const params = new URLSearchParams({ q });
  if (book) params.set("book", book);
  const data = await readJSON<{ hits: SearchHit[] }>(
    await fetch(`/api/search?${params.toString()}`),
  );
  return data.hits ?? [];
}

export async function shutdown(): Promise<void> {
  await fetch("/api/shutdown", { method: "POST" });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const digits = v >= 10 || i === 0 ? 0 : 1;
  return `${v.toFixed(digits)} ${units[i]}`;
}
