import { useMemo, useState } from "react";

const MORSE: Record<string, string> = {
  A: ".-",
  B: "-...",
  C: "-.-.",
  D: "-..",
  E: ".",
  F: "..-.",
  G: "--.",
  H: "....",
  I: "..",
  J: ".---",
  K: "-.-",
  L: ".-..",
  M: "--",
  N: "-.",
  O: "---",
  P: ".--.",
  Q: "--.-",
  R: ".-.",
  S: "...",
  T: "-",
  U: "..-",
  V: "...-",
  W: ".--",
  X: "-..-",
  Y: "-.--",
  Z: "--..",
  "0": "-----",
  "1": ".----",
  "2": "..---",
  "3": "...--",
  "4": "....-",
  "5": ".....",
  "6": "-....",
  "7": "--...",
  "8": "---..",
  "9": "----.",
};

const TEXT = Object.fromEntries(Object.entries(MORSE).map(([letter, code]) => [code, letter]));

export default function Morse() {
  const [text, setText] = useState("SOS");
  const encoded = useMemo(
    () =>
      text
        .toUpperCase()
        .split(/\s+/)
        .map((word) =>
          word
            .split("")
            .map((ch) => MORSE[ch] ?? "")
            .filter(Boolean)
            .join(" "),
        )
        .filter(Boolean)
        .join(" / "),
    [text],
  );
  const [code, setCode] = useState("... --- ...");
  const decoded = useMemo(
    () =>
      code
        .trim()
        .split(/\s*\/\s*/)
        .map((word) =>
          word
            .trim()
            .split(/\s+/)
            .map((token) => TEXT[token] ?? "")
            .join(""),
        )
        .join(" "),
    [code],
  );

  return (
    <div className="tool-pane">
      <label className="field">
        Text
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} />
      </label>
      <p className="result mono">{encoded || "—"}</p>
      <label className="field">
        Morse
        <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={3} />
      </label>
      <p className="result">{decoded || "—"}</p>
      <p className="lede">Separate letters with spaces and words with /.</p>
    </div>
  );
}
