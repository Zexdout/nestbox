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
import GamesView from "./GamesView";
import MapView from "./MapView";
import MediaView from "./MediaView";
import ToolsView from "./ToolsView";
import { GAMES, GameId, TOOLS, ToolId, matchOffline } from "./offline/catalog";

type Section = "home" | "reference" | "preparedness" | "media" | "maps" | "tools" | "games";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "reference", label: "Reference" },
  { id: "preparedness", label: "Preparedness" },
  { id: "media", label: "Media" },
  { id: "maps", label: "Maps" },
  { id: "tools", label: "Tools" },
  { id: "games", label: "Games" },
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
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [activeGame, setActiveGame] = useState<GameId | null>(null);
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
    const local = matchOffline(q);
    const localHits: SearchHit[] = [
      ...local.tools.map((item) => ({
        title: item.title,
        bookId: `tool:${item.id}`,
        bookTitle: "Tools",
        path: item.id,
        kind: "tool" as const,
        viewerURL: `tool:${item.id}`,
        contentURL: "",
      })),
      ...local.games.map((item) => ({
        title: item.title,
        bookId: `game:${item.id}`,
        bookTitle: "Games",
        path: item.id,
        kind: "game" as const,
        viewerURL: `game:${item.id}`,
        contentURL: "",
      })),
    ];
    try {
      const results = await searchLibrary(q);
      setHits([...localHits, ...results]);
    } catch (err) {
      setHits(localHits);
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
    setActiveTool(null);
    setActiveGame(null);
  }

  function openBook(book: Book) {
    setActiveId(book.id);
    setActiveTitle(book.title);
    setActiveMap(null);
    setActiveMedia(null);
    setActiveTool(null);
    setActiveGame(null);
    setReaderURL(book.viewerURL);
  }

  function openMap(item: MapItem) {
    setActiveId(item.id);
    setActiveTitle(item.title);
    setReaderURL(null);
    setActiveMedia(null);
    setActiveTool(null);
    setActiveGame(null);
    setActiveMap(item);
  }

  function openMedia(group: MediaGroup, path?: string) {
    setActiveId(group.id);
    setActiveTitle(group.title);
    setActiveMap(null);
    setReaderURL(null);
    setActiveTool(null);
    setActiveGame(null);
    setActiveMedia(group);
    setActiveMediaPath(path ?? group.items[0]?.path ?? null);
  }

  function openTool(id: ToolId) {
    const item = TOOLS.find((tool) => tool.id === id);
    setActiveId(`tool:${id}`);
    setActiveTitle(item?.title ?? "Tool");
    setActiveMap(null);
    setActiveMedia(null);
    setReaderURL(null);
    setActiveGame(null);
    setActiveTool(id);
  }

  function openGame(id: GameId) {
    const item = GAMES.find((game) => game.id === id);
    setActiveId(`game:${id}`);
    setActiveTitle(item?.title ?? "Game");
    setActiveMap(null);
    setActiveMedia(null);
    setReaderURL(null);
    setActiveTool(null);
    setActiveGame(id);
  }

  function openHit(hit: SearchHit) {
    if (hit.kind === "tool") {
      openTool(hit.path as ToolId);
      return;
    }
    if (hit.kind === "game") {
      openGame(hit.path as GameId);
      return;
    }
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
    setActiveTool(null);
    setActiveGame(null);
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
  const literaturePdfs = useMemo(() => media.filter((group) => group.kind === "literature"), [media]);
  const reading = Boolean(readerURL || activeMap || activeMedia || activeTool || activeGame);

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
            placeholder="Search books, tools, and games"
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
                    className={activeId === hit.viewerURL || activeId === hit.bookId ? "card active" : "card"}
                    type="button"
                    onClick={() => openHit(hit)}
                  >
                    <p className="card-title">{hit.title}</p>
                    <p className="muted">{hit.bookTitle}</p>
                  </button>
                ))}
              </div>
              {reading ? (
                <Reader
                  activeTitle={activeTitle}
                  onBack={clearReader}
                  map={activeMap}
                  media={activeMedia}
                  mediaPath={activeMediaPath}
                  readerURL={readerURL}
                  tool={activeTool}
                  game={activeGame}
                />
              ) : null}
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
            <button type="button" className="home-card" onClick={() => goSection("tools")}>
              <span className="home-kicker">Tools</span>
              <span className="home-title">Calculator, water, notes, and codes</span>
              <span className="muted">{countLabel(TOOLS.length, "tool", "tools")}</span>
            </button>
            <button type="button" className="home-card" onClick={() => goSection("games")}>
              <span className="home-kicker">Games</span>
              <span className="home-title">Chess, checkers, solitaire, minesweeper</span>
              <span className="muted">{countLabel(GAMES.length, "game", "games")}</span>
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
                  {literaturePdfs.length > 0 ? (
                    <MediaGroupShelf
                      title="Literature"
                      groups={literaturePdfs}
                      activeId={activeId}
                      empty="No PDF books yet."
                      onOpen={openMedia}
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
              {section === "tools" ? (
                <OfflineShelf
                  title="Tools"
                  lede="Utilities that stay on this computer."
                  items={TOOLS}
                  activeId={activeId}
                  prefix="tool"
                  onOpen={openTool}
                />
              ) : null}
              {section === "games" ? (
                <OfflineShelf
                  title="Games"
                  lede="Classic games with original Nestbox boards."
                  items={GAMES}
                  activeId={activeId}
                  prefix="game"
                  onOpen={openGame}
                />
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
                tool={activeTool}
                game={activeGame}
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

function OfflineShelf<T extends string>({
  title,
  lede,
  items,
  activeId,
  prefix,
  onOpen,
}: {
  title: string;
  lede: string;
  items: { id: T; title: string; description: string }[];
  activeId: string | null;
  prefix: string;
  onOpen: (id: T) => void;
}) {
  return (
    <>
      <div className="stage-head compact">
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
      </div>
      <div className="cards">
        {items.map((item) => (
          <button
            key={item.id}
            className={activeId === `${prefix}:${item.id}` ? "card active" : "card"}
            type="button"
            onClick={() => onOpen(item.id)}
          >
            <p className="card-title">{item.title}</p>
            <p className="muted">{item.description}</p>
          </button>
        ))}
      </div>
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
  tool,
  game,
}: {
  activeTitle: string | null;
  onBack: () => void;
  map: MapItem | null;
  media: MediaGroup | null;
  mediaPath: string | null;
  readerURL: string | null;
  tool: ToolId | null;
  game: GameId | null;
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
      ) : tool ? (
        <ToolsView key={tool} id={tool} />
      ) : game ? (
        <GamesView key={game} id={game} />
      ) : readerURL ? (
        <iframe key={readerURL} title="Offline reader" src={readerURL} />
      ) : null}
    </section>
  );
}
