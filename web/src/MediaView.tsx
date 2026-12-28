import { useEffect, useState } from "react";
import { MediaGroup, MediaItem } from "./api";

export default function MediaView({
  group,
  activePath,
}: {
  group: MediaGroup;
  activePath: string | null;
}) {
  const initial = group.items.find((item) => item.path === activePath) ?? group.items[0];
  const [current, setCurrent] = useState<MediaItem | undefined>(initial);

  useEffect(() => {
    setCurrent(group.items.find((item) => item.path === activePath) ?? group.items[0]);
  }, [group, activePath]);

  if (!current) {
    return (
      <div className="reader-empty">
        <h2>{group.title}</h2>
        <p>Nothing to play in this collection.</p>
      </div>
    );
  }

  const list = group.items.length > 1;
  const tracks = list ? (
    <ol className="track-list">
      {group.items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className={item.id === current.id ? "active" : ""}
            onClick={() => setCurrent(item)}
          >
            {item.title}
          </button>
        </li>
      ))}
    </ol>
  ) : null;
  const sheet = group.kind === "sheet-music" || group.kind === "literature";
  return (
    <div className={sheet ? "media-pane sheet" : "media-pane"}>
      <div className="media-heading">
        <h2>{current.title}</h2>
        <p>
          {[
            group.kind === "movie" || group.title === current.title || group.title === current.creator
              ? ""
              : group.title,
            current.creator,
            current.year,
            current.rights,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {sheet ? tracks : null}
      {group.kind === "music" ? (
        <audio key={current.mediaURL} src={current.mediaURL} controls autoPlay />
      ) : null}
      {group.kind === "movie" || group.kind === "television" ? (
        <video key={current.mediaURL} src={current.mediaURL} controls autoPlay playsInline />
      ) : null}
      {sheet ? <iframe key={current.mediaURL} title={current.title} src={current.mediaURL} /> : null}
      {sheet ? null : tracks}
    </div>
  );
}
