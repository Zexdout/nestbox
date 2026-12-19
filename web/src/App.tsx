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

type Section = "home" | "reference" | "preparedness" | "media" | "maps";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "reference", label: "Reference" },
  { id: "preparedness", label: "Preparedness" },
  { id: "media", label: "Media" },
  { id: "maps", label: "Maps" },
];

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [maps, setMaps] = useState<MapItem[]>([]);
  const [media, setMedia] = useState<MediaGroup[]>([]);
  const [section, setSection] = useState<Section>("home");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [readerURL, setReaderURL] = useState<string | null>(null);
  const [activeMap, setActiveMap] = useState<MapItem | null>(null);
  const [activeMedia, setActiveMedia] = useState<MediaGroup | null>(null);
  const [activeMediaPath, setActiveMediaPath] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState<string | null>(null);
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
    clearReader();
    try {
      const results = await searchLibrary(q);
      setHits(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  }

  function clearReader() {
    setActiveId(null);
    setActiveTitle(null);
    setReaderURL(null);
    setActiveMap(null);
    setActiveMedia(null);
    setActiveMediaPath(null);
  }

  function openBook(book: Book) {
    setActiveId(book.id);
    setActiveTitle(book.title);
    setActiveMap(null);
    setActiveMedia(null);
    setReaderURL(book.viewerURL);
  }

  function openMap(item: MapItem) {
    setActiveId(item.id);
    setActiveTitle(item.title);
    setReaderURL(null);
    setActiveMedia(null);
    setActiveMap(item);
  }

  function openMedia(group: MediaGroup, path?: string) {
    setActiveId(group.id);
    setActiveTitle(group.title);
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
    setActiveTitle(hit.title);
    setActiveMap(null);
    setActiveMedia(null);
    setReaderURL(hit.contentURL || hit.viewerURL);
  }

  function goSection(next: Section) {
    setSection(next);
    setHits(null);
    setQuery("");
    clearReader();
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
    return health.kiwix ? "Offline" : "Reader offline";
  }, [health]);

  const reference = useMemo(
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
  const reading = Boolean(readerURL || activeMap || activeMedia);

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
    <div className={reading ? "app reading" : "app"}>
      <div className="chrome">
      <header className="masthead">
        <button className="brand" type="button" onClick={() => goSection("home")}>
          <span className="wordmark">Nestbox</span>
          <span className="tagline">Offline library</span>
        </button>
        <form className="search-bar" onSubmit={onSearch}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search every book on this drive"
            aria-label="Search the offline library"
            autoComplete="off"
          />
          <button type="submit" disabled={searching}>
            {searching ? "Searching" : "Search"}
          </button>
        </form>
        <div className="masthead-actions">
          <span className="meta">{status}</span>
          <button className="stop" type="button" onClick={onShutdown} disabled={stopping}>
            {stopping ? "Stopping…" : "Shut down"}
          </button>
        </div>
      </header>

      <nav className="sections" aria-label="Library sections">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={section === item.id && !hits ? "section active" : "section"}
            onClick={() => goSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      </div>

      {error ? <p className="error banner">{error}</p> : null}

      {hits ? (
        <main className="stage">
          <div className="stage-head">
            <h1>Search</h1>
            <button
              type="button"
              className="plain"
              onClick={() => {
                setHits(null);
                setQuery("");
              }}
            >
              Clear search
            </button>
          </div>
          {hits.length === 0 ? (
            <p className="empty">No matches in the local library.</p>
          ) : (
            <div className={reading ? "browse split" : "browse"}>
              <div className="cards">
                {hits.map((hit) => (
                  <button
                    key={`${hit.bookId}-${hit.path}-${hit.title}`}
                    className={activeId === hit.viewerURL ? "card active" : "card"}
                    type="button"
                    onClick={() => openHit(hit)}
                  >
                    <p className="card-title">{hit.title}</p>
                    <p className="muted">{hit.bookTitle}</p>
                  </button>
                ))}
              </div>
              {reading ? <Reader activeTitle={activeTitle} onBack={clearReader} map={activeMap} media={activeMedia} mediaPath={activeMediaPath} readerURL={readerURL} /> : null}
            </div>
          )}
        </main>
      ) : section === "home" ? (
        <main className="stage">
          <div className="stage-head">
            <h1>What do you want to open?</h1>
            <p className="lede">Everything here stays on this computer. Pick a section, or search.</p>
          </div>
          <div className="home-grid">
            <button type="button" className="home-card" onClick={() => goSection("reference")}>
              <span className="home-kicker">Reference</span>
              <span className="home-title">Wikipedia and reference books</span>
              <span className="muted">{countLabel(reference.length, "library", "libraries")}</span>
            </button>
            <button type="button" className="home-card" onClick={() => goSection("preparedness")}>
              <span className="home-kicker">Preparedness</span>
              <span className="home-title">Medicine, water, food, and repair</span>
              <span className="muted">{countLabel(preparedness.length, "library", "libraries")}</span>
            </button>
            <button type="button" className="home-card" onClick={() => goSection("media")}>
              <span className="home-kicker">Media</span>
              <span className="home-title">Books, music, films, and scores</span>
              <span className="muted">{countLabel(literature.length + media.length, "collection", "collections")}</span>
            </button>
            <button type="button" className="home-card" onClick={() => goSection("maps")}>
              <span className="home-kicker">Maps</span>
              <span className="home-title">Oregon, Washington, Idaho, California</span>
              <span className="muted">{countLabel(maps.length, "map", "maps")}</span>
            </button>
          </div>
        </main>
      ) : (
        <main className="stage">
          <div className={reading ? "browse split" : "browse"}>
            <div className="shelf">
              {section === "reference" ? (
                <Shelf
                  title="Reference"
                  empty="No reference libraries found. Place Wikipedia files in content/wikipedia, then start Nestbox again."
                  books={reference}
                  activeId={activeId}
                  onOpen={openBook}
                />
              ) : null}
              {section === "preparedness" ? (
                <Shelf
                  title="Preparedness"
                  empty="No preparedness libraries yet. Place .zim files in content/preparedness, then start Nestbox again."
                  books={preparedness}
                  activeId={activeId}
                  onOpen={openBook}
                />
              ) : null}
              {section === "media" ? (
                <>
                  <div className="stage-head compact">
                    <h1>Media</h1>
                    <p className="lede">Books, recordings, films, and scores on this drive.</p>
                  </div>
                  {literature.length === 0 && media.length === 0 ? (
                    <p className="empty">No media collections yet. Place files in content/media, then start Nestbox again.</p>
                  ) : null}
                  {literature.length > 0 ? (
                    <Shelf
                      title="Literature"
                      empty="No literature yet."
                      books={literature}
                      activeId={activeId}
                      onOpen={openBook}
                      compact
                    />
                  ) : null}
                  {music.length > 0 ? <MediaGroupShelf title="Music" groups={music} activeId={activeId} empty="No recordings yet." onOpen={openMedia} /> : null}
                  {movies.length > 0 ? <MediaGroupShelf title="Movies" groups={movies} activeId={activeId} empty="No films yet." onOpen={openMedia} /> : null}
                  {television.length > 0 ? <MediaGroupShelf title="Television" groups={television} activeId={activeId} empty="No television yet." onOpen={openMedia} /> : null}
                  {sheetMusic.length > 0 ? <MediaGroupShelf title="Sheet music" groups={sheetMusic} activeId={activeId} empty="No sheet music yet." onOpen={openMedia} /> : null}
                </>
              ) : null}
              {section === "maps" ? (
                <>
                  <div className="stage-head compact">
                    <h1>Maps</h1>
                    <p className="lede">Offline street maps. Pan and zoom stay on this computer.</p>
                  </div>
                  {maps.length === 0 ? (
                    <p className="empty">No offline maps yet. Place .pmtiles files in content/maps, then start Nestbox again.</p>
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
              ) : null}
            </div>
            {reading ? (
              <Reader
                activeTitle={activeTitle}
                onBack={clearReader}
                map={activeMap}
                media={activeMedia}
                mediaPath={activeMediaPath}
                readerURL={readerURL}
              />
            ) : (
              <div className="reader-empty desktop-only">
                <h2>Nothing open yet</h2>
                <p>Choose an item on the left. It opens here.</p>
              </div>
            )}
          </div>
        </main>
      )}

      <footer className="colophon">
        Wikipedia, Wikibooks, and Appropedia are CC BY-SA. Maps are © OpenStreetMap contributors, tiles by Protomaps.
        Nestbox stays on this computer.
      </footer>
    </div>
  );
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function Shelf({
  title,
  empty,
  books,
  activeId,
  onOpen,
  compact = false,
}: {
  title: string;
  empty: string;
  books: Book[];
  activeId: string | null;
  onOpen: (book: Book) => void;
  compact?: boolean;
}) {
  return (
    <>
      <div className="stage-head compact">
        {compact ? <h2 className="subhead">{title}</h2> : <h1>{title}</h1>}
      </div>
      {books.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <div className="cards">
          {books.map((book) => (
            <button
              key={book.id}
              className={activeId === book.id ? "card active" : "card"}
              type="button"
              onClick={() => onOpen(book)}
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
  );
}

function MediaGroupShelf({
  title,
  groups,
  activeId,
  empty,
  onOpen,
}: {
  title: string;
  groups: MediaGroup[];
  activeId: string | null;
  empty: string;
  onOpen: (group: MediaGroup) => void;
}) {
  return (
    <>
      <h2 className="subhead">{title}</h2>
      {groups.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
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
      )}
    </>
  );
}

function Reader({
  activeTitle,
  onBack,
  map,
  media,
  mediaPath,
  readerURL,
}: {
  activeTitle: string | null;
  onBack: () => void;
  map: MapItem | null;
  media: MediaGroup | null;
  mediaPath: string | null;
  readerURL: string | null;
}) {
  return (
    <section className="reader" aria-label="Reader">
      <div className="reader-bar">
        <button type="button" className="plain" onClick={onBack}>
          Back
        </button>
        <p>{activeTitle}</p>
      </div>
      {map ? (
        <MapView key={map.id} map={map} />
      ) : media ? (
        <MediaView key={media.id} group={media} activePath={mediaPath} />
      ) : readerURL ? (
        <iframe key={readerURL} title="Offline reader" src={readerURL} />
      ) : null}
    </section>
  );
}
