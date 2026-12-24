import { useEffect, useState } from "react";

function format(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

export default function Timer() {
  const [mode, setMode] = useState<"countdown" | "stopwatch">("countdown");
  const [minutes, setMinutes] = useState("5");
  const [remaining, setRemaining] = useState(5 * 60 * 1000);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const base = mode === "countdown" ? remaining : elapsed;
    const id = window.setInterval(() => {
      const delta = Date.now() - started;
      if (mode === "countdown") {
        const next = Math.max(0, base - delta);
        setRemaining(next);
        if (next === 0) setRunning(false);
      } else {
        setElapsed(base + delta);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [running, mode]);

  function reset() {
    setRunning(false);
    if (mode === "countdown") {
      const next = Math.max(0, Number(minutes) || 0) * 60 * 1000;
      setRemaining(next);
    } else {
      setElapsed(0);
    }
  }

  return (
    <div className="tool-pane">
      <div className="chip-row">
        <button type="button" className={mode === "countdown" ? "chip active" : "chip"} onClick={() => { setMode("countdown"); setRunning(false); }}>
          Countdown
        </button>
        <button type="button" className={mode === "stopwatch" ? "chip active" : "chip"} onClick={() => { setMode("stopwatch"); setRunning(false); }}>
          Stopwatch
        </button>
      </div>
      {mode === "countdown" ? (
        <label className="field">
          Minutes
          <input
            value={minutes}
            onChange={(e) => {
              setMinutes(e.target.value);
              setRunning(false);
              setRemaining(Math.max(0, Number(e.target.value) || 0) * 60 * 1000);
            }}
            inputMode="decimal"
          />
        </label>
      ) : null}
      <p className="timer-face">{format(mode === "countdown" ? remaining : elapsed)}</p>
      <div className="chip-row">
        <button type="button" className="chip active" onClick={() => setRunning((value) => !value)}>
          {running ? "Pause" : "Start"}
        </button>
        <button type="button" className="chip" onClick={reset}>
          Reset
        </button>
      </div>
    </div>
  );
}
