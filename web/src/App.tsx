import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  Book,
  Health,
  SearchHit,
  formatBytes,
  getHealth,
  getLibrary,
  searchLibrary,
  shutdown,
} from "./api";

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [readerURL, setReaderURL] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [h, lib] = await Promise.all([getHealth(), getLibrary()]);
        if (cancelled) return;
        setHealth(h);
        setBooks(lib);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load Nestbox.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSearch(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      setHits(null);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const results = await searchLibrary(q);
      setHits(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  }

  function openBook(book: Book) {
    setActiveId(book.id);
    setReaderURL(book.viewerURL);
  }

  function openHit(hit: SearchHit) {
    setActiveId(hit.viewerURL);
    setReaderURL(hit.contentURL || hit.viewerURL);
  }

  async function onShutdown() {
    setStopping(true);
    try {
      await shutdown();
    } catch {
      // The server may close the connection before the response arrives.
    }
    setStopped(true);
  }

  const status = useMemo(() => {
    if (!health) return "Starting";
    const bits = [health.bind, "offline"];
    if (!health.kiwix) bits.push("reader offline");
    return bits.join(" · ");
  }, [health]);

  if (stopped) {
    return (
      <div className="app">
        <div className="stopped">
          <h1>Nestbox</h1>
          <p>The local library has stopped.</p>
          <p>You can close this tab and safely eject the drive.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <h1 className="wordmark">Nestbox</h1>
          <p className="tagline">Plug in. Open. Know.</p>
          <p className="meta">{status}</p>
        </div>
        <div className="masthead-actions">
          <button className="stop" type="button" onClick={onShutdown} disabled={stopping}>
            {stopping ? "Stopping…" : "Shut Down Nestbox"}
          </button>
        </div>
      </header>

      <form className="search-bar" onSubmit={onSearch}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the offline library"
          aria-label="Search the offline library"
          autoComplete="off"
        />
        <button type="submit" disabled={searching}>
          {searching ? "Searching" : "Search"}
        </button>
      </form>

      <div className="layout">
        <aside className="pane">
          {error ? <p className="error">{error}</p> : null}

          {hits ? (
            <>
              <h2>Results</h2>
              <button
                type="button"
                className="plain"
                onClick={() => {
                  setHits(null);
                  setQuery("");
                }}
              >
                Back to the collection
              </button>
              {hits.length === 0 ? (
                <p className="empty">No matching articles in the local library.</p>
              ) : (
                <div className="cards">
                  {hits.map((hit) => (
                    <button
                      key={`${hit.bookId}-${hit.path}-${hit.title}`}
                      className={activeId === hit.viewerURL ? "hit active" : "hit"}
                      type="button"
                      onClick={() => openHit(hit)}
                    >
                      <p className="hit-title">{hit.title}</p>
                      <p className="muted">{hit.bookTitle}</p>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <h2>The collection</h2>
              {books.length === 0 ? (
                <p className="empty">
                  No ZIM libraries found. Place Wikipedia files in the content/wikipedia folder on
                  this drive, then start Nestbox again.
                </p>
              ) : (
                <div className="cards">
                  {books.map((book) => (
                    <button
                      key={book.id}
                      className={activeId === book.id ? "card active" : "card"}
                      type="button"
                      onClick={() => openBook(book)}
                    >
                      <p className="card-title">{book.title}</p>
                      <p className="muted">
                        {book.description} · {formatBytes(book.sizeBytes)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </aside>

        <section className="reader" aria-label="Reader">
          {readerURL ? (
            <iframe key={readerURL} title="Offline reader" src={readerURL} />
          ) : (
            <div className="reader-empty">
              <h2>Offline library</h2>
              <p>Choose a collection, or search. Pages open here. Nothing leaves this computer.</p>
              <p>No account. No subscription. No internet.</p>
            </div>
          )}
        </section>
      </div>

      <footer className="colophon">
        Wikipedia and other ZIM collections are available under CC BY-SA. Reader powered by Kiwix.
        Nestbox stays on this computer.
      </footer>
    </div>
  );
}
