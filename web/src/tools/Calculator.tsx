import { useState } from "react";

const KEYS = ["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "0", ".", "=", "+"];

function apply(left: number, op: string, right: number) {
  if (op === "+") return left + right;
  if (op === "-") return left - right;
  if (op === "*") return left * right;
  if (op === "/") return right === 0 ? NaN : left / right;
  return right;
}

function show(value: number) {
  if (!Number.isFinite(value)) return "Error";
  return String(Number(value.toPrecision(12)));
}

export default function Calculator() {
  const [display, setDisplay] = useState("0");
  const [stored, setStored] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);

  function press(key: string) {
    if (key === "C") {
      setDisplay("0");
      setStored(null);
      setOp(null);
      setFresh(true);
      return;
    }
    if ("0123456789.".includes(key)) {
      setDisplay((current) => {
        if (fresh || current === "Error") return key === "." ? "0." : key;
        if (key === "." && current.includes(".")) return current;
        return current === "0" && key !== "." ? key : current + key;
      });
      setFresh(false);
      return;
    }
    const value = Number(display);
    if (key === "=") {
      if (stored === null || !op) return;
      setDisplay(show(apply(stored, op, value)));
      setStored(null);
      setOp(null);
      setFresh(true);
      return;
    }
    if (stored !== null && op && !fresh) {
      const next = apply(stored, op, value);
      setDisplay(show(next));
      setStored(next);
    } else {
      setStored(value);
    }
    setOp(key);
    setFresh(true);
  }

  return (
    <div className="tool-pane">
      <p className="calc-display" aria-live="polite">
        {display}
      </p>
      <div className="calc-grid">
        <button type="button" className="calc-key wide" onClick={() => press("C")}>
          Clear
        </button>
        {KEYS.map((key) => (
          <button key={key} type="button" className="calc-key" onClick={() => press(key)}>
            {key}
          </button>
        ))}
      </div>
    </div>
  );
}
