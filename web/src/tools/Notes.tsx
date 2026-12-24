import { useEffect, useState } from "react";
import { loadJSON, saveJSON } from "../offline/storage";

type CheckItem = { id: string; text: string; done: boolean };
type Note = { id: string; title: string; body: string; items: CheckItem[] };

const KEY = "nestbox.notes";

function newId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Notes() {
  const [notes, setNotes] = useState<Note[]>(() => loadJSON<Note[]>(KEY, []));
  const [activeId, setActiveId] = useState<string | null>(notes[0]?.id ?? null);
  const active = notes.find((note) => note.id === activeId) ?? null;

  useEffect(() => {
    saveJSON(KEY, notes);
  }, [notes]);

  function update(next: Note) {
    setNotes((current) => current.map((note) => (note.id === next.id ? next : note)));
  }

  function addNote() {
    const note: Note = { id: newId(), title: "New note", body: "", items: [] };
    setNotes((current) => [note, ...current]);
    setActiveId(note.id);
  }

  return (
    <div className="tool-pane notes-pane">
      <div className="notes-list">
        <button type="button" className="chip active" onClick={addNote}>
          New note
        </button>
        {notes.map((note) => (
          <button
            key={note.id}
            type="button"
            className={note.id === activeId ? "card active" : "card"}
            onClick={() => setActiveId(note.id)}
          >
            <p className="card-title">{note.title || "Untitled"}</p>
          </button>
        ))}
      </div>
      {active ? (
        <div className="notes-editor">
          <label className="field">
            Title
            <input value={active.title} onChange={(e) => update({ ...active, title: e.target.value })} />
          </label>
          <label className="field">
            Note
            <textarea value={active.body} onChange={(e) => update({ ...active, body: e.target.value })} rows={6} />
          </label>
          <div className="chip-row">
            <button
              type="button"
              className="chip"
              onClick={() => update({ ...active, items: [...active.items, { id: newId(), text: "", done: false }] })}
            >
              Add checklist item
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => {
                setNotes((current) => current.filter((note) => note.id !== active.id));
                setActiveId(null);
              }}
            >
              Delete note
            </button>
          </div>
          <ul className="checklist">
            {active.items.map((item) => (
              <li key={item.id}>
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={(e) =>
                    update({
                      ...active,
                      items: active.items.map((entry) => (entry.id === item.id ? { ...entry, done: e.target.checked } : entry)),
                    })
                  }
                />
                <input
                  value={item.text}
                  onChange={(e) =>
                    update({
                      ...active,
                      items: active.items.map((entry) => (entry.id === item.id ? { ...entry, text: e.target.value } : entry)),
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="empty">Create a note to keep a list on this computer.</p>
      )}
    </div>
  );
}
