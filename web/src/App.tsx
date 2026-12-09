import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  Book,
  Health,
  MapItem,
  MediaGroup,
  SearchHit,
  formatBytes,
  getHealth,
  getLibrary,
  searchLibrary,
  shutdown,
} from "./api";
import MapView from "./MapView";
import MediaView from "./MediaView";

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [maps, setMaps] = useState<MapItem[]>([]);
  const [media, setMedia] = useState<MediaGroup[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [readerURL, setReaderURL] = useState<string | null>(null);
  const [activeMap, setActiveMap] = useState<MapItem | null>(null);
  const [activeMedia, setActiveMedia] = useState<MediaGroup | null>(null);
  const [activeMediaPath, setActiveMediaPath] = useState<string | null>(null);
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
        setBooks(lib.books);
        setMaps(lib.maps);
        setMedia(lib.media);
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
    setActiveMap(null);
    setActiveMedia(null);
    setReaderURL(book.viewerURL);
  }

  function openMap(item: MapItem) {
    setActiveId(item.id);
    setReaderURL(null);
    setActiveMedia(null);
    setActiveMap(item);
  }

  function openMedia(group: MediaGroup, path?: string) {
    setActiveId(group.id);
    setActiveMap(null);
    setReaderURL(null);
    setActiveMedia(group);
    setActiveMediaPath(path ?? group.items[0]?.path ?? null);
  }

  function openHit(hit: SearchHit) {
    if (hit.kind === "media") {
      const group = media.find((item) => item.id === hit.bookId);
      if (group) {
        openMedia(group, hit.path);
        return;
      }
    }
    setActiveId(hit.viewerURL);
    setActiveMap(null);
    setActiveMedia(null);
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

  const wikipedia = useMemo(
    () => books.filter((book) => book.category !== "preparedness" && book.category !== "literature"),
    [books],
  );
  const preparedness = useMemo(
    () => books.filter((book) => book.category === "preparedness"),
    [books],
  );
  const literature = useMemo(
    () => books.filter((book) => book.category === "literature"),
    [books],
  );
  const music = useMemo(() => media.filter((group) => group.kind === "music"), [media]);
  const movies = useMemo(() => media.filter((group) => group.kind === "movie"), [media]);
  const television = useMemo(() => media.filter((group) => group.kind === "television"), [media]);
  const sheetMusic = useMemo(() => media.filter((group) => group.kind === "sheet-music"), [media]);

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
                <p className="empty">No matches in the local library.</p>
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
              {wikipedia.length === 0 ? (
                <p className="empty">
                  No ZIM libraries found. Place Wikipedia files in the content/wikipedia folder on
                  this drive, then start Nestbox again.
                </p>
              ) : (
                <div className="cards">
                  {wikipedia.map((book) => (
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

              <h2 className="section-heading">Preparedness</h2>
              {preparedness.length === 0 ? (
                <p className="empty">
                  No preparedness libraries yet. Place .zim files in content/preparedness, then
                  start Nestbox again.
                </p>
              ) : (
                <div className="cards">
                  {preparedness.map((book) => (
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

              <h2 className="section-heading">Public domain</h2>
              <h3 className="subhead">Literature</h3>
              {literature.length === 0 ? (
                <p className="empty">
                  No literature yet. Run make fetch-media, or place Gutenberg .zim files in
                  content/media/literature, then start Nestbox again.
                </p>
              ) : (
                <div className="cards">
                  {literature.map((book) => (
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

              <h3 className="subhead">Music</h3>
              <MediaShelf
                groups={music}
                activeId={activeId}
                empty="No recordings yet. Place audio files in content/media/music, then start Nestbox again."
                onOpen={openMedia}
              />
              <h3 className="subhead">Movies</h3>
              <MediaShelf
                groups={movies}
                activeId={activeId}
                empty="No films yet. Place video files in content/media/movies, then start Nestbox again."
                onOpen={openMedia}
              />
              <h3 className="subhead">Television</h3>
              <MediaShelf
                groups={television}
                activeId={activeId}
                empty="No television yet. Place episodes in content/media/television, then start Nestbox again."
                onOpen={openMedia}
              />
              <h3 className="subhead">Sheet music</h3>
              <MediaShelf
                groups={sheetMusic}
                activeId={activeId}
                empty="No sheet music yet. Place PDF scores in content/media/sheet-music, then start Nestbox again."
                onOpen={openMedia}
              />

              <h2 className="section-heading">Maps</h2>
              {maps.length === 0 ? (
                <p className="empty">
                  No offline maps yet. Place .pmtiles files in content/maps, then start Nestbox
                  again.
                </p>
              ) : (
                <div className="cards">
                  {maps.map((item) => (
                    <button
                      key={item.id}
                      className={activeId === item.id ? "card active" : "card"}
                      type="button"
                      onClick={() => openMap(item)}
                    >
                      <p className="card-title">{item.title}</p>
                      <p className="muted">
                        {item.description} · {formatBytes(item.sizeBytes)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </aside>

        <section className="reader" aria-label="Reader">
          {activeMap ? (
            <MapView key={activeMap.id} map={activeMap} />
          ) : activeMedia ? (
            <MediaView key={activeMedia.id} group={activeMedia} activePath={activeMediaPath} />
          ) : readerURL ? (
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
        Public-domain literature is from Project Gutenberg. Recordings are from Musopen. Sheet
        music is from the Mutopia Project. Films and television are public-domain copies from the
        Internet Archive; some are still copyrighted outside the United States. Wikipedia,
        Wikibooks, and Appropedia are CC BY-SA. Maps are © OpenStreetMap contributors (ODbL), tiles
        by Protomaps. Nestbox stays on this computer.
      </footer>
    </div>
  );
}

function MediaShelf({
  groups,
  activeId,
  empty,
  onOpen,
}: {
  groups: MediaGroup[];
  activeId: string | null;
  empty: string;
  onOpen: (group: MediaGroup) => void;
}) {
  if (groups.length === 0) {
    return <p className="empty">{empty}</p>;
  }
  return (
    <div className="cards">
      {groups.map((group) => (
        <button
          key={group.id}
          className={activeId === group.id ? "card active" : "card"}
          type="button"
          onClick={() => onOpen(group)}
        >
          <p className="card-title">{group.title}</p>
          <p className="muted">
            {group.description} · {formatBytes(group.sizeBytes)}
          </p>
        </button>
      ))}
    </div>
  );
}
