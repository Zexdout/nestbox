import { useMemo, useState } from "react";

const NATO: Record<string, string> = {
  A: "Alfa",
  B: "Bravo",
  C: "Charlie",
  D: "Delta",
  E: "Echo",
  F: "Foxtrot",
  G: "Golf",
  H: "Hotel",
  I: "India",
  J: "Juliett",
  K: "Kilo",
  L: "Lima",
  M: "Mike",
  N: "November",
  O: "Oscar",
  P: "Papa",
  Q: "Quebec",
  R: "Romeo",
  S: "Sierra",
  T: "Tango",
  U: "Uniform",
  V: "Victor",
  W: "Whiskey",
  X: "X-ray",
  Y: "Yankee",
  Z: "Zulu",
  "0": "Zero",
  "1": "One",
  "2": "Two",
  "3": "Three",
  "4": "Four",
  "5": "Five",
  "6": "Six",
  "7": "Seven",
  "8": "Eight",
  "9": "Nine",
};

export default function Phonetic() {
  const [text, setText] = useState("NESTBOX");
  const spelled = useMemo(
    () =>
      text
        .toUpperCase()
        .split("")
        .map((ch) => (ch === " " ? "/" : NATO[ch] ?? ch))
        .join(" "),
    [text],
  );

  return (
    <div className="tool-pane">
      <label className="field">
        Spell this
        <input value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="result">{spelled}</p>
      <div className="phonetic-grid">
        {Object.entries(NATO).map(([letter, word]) => (
          <p key={letter}>
            <strong>{letter}</strong> {word}
          </p>
        ))}
      </div>
    </div>
  );
}
