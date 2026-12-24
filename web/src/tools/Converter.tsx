import { useMemo, useState } from "react";

type Unit = { id: string; label: string; toBase: (n: number) => number; fromBase: (n: number) => number };

const linear = (id: string, label: string, factor: number): Unit => ({
  id,
  label,
  toBase: (n) => n * factor,
  fromBase: (n) => n / factor,
});

const GROUPS: { id: string; label: string; units: Unit[] }[] = [
  {
    id: "length",
    label: "Length",
    units: [
      linear("mm", "Millimeters", 0.001),
      linear("cm", "Centimeters", 0.01),
      linear("m", "Meters", 1),
      linear("km", "Kilometers", 1000),
      linear("in", "Inches", 0.0254),
      linear("ft", "Feet", 0.3048),
      linear("yd", "Yards", 0.9144),
      linear("mi", "Miles", 1609.344),
    ],
  },
  {
    id: "mass",
    label: "Mass",
    units: [
      linear("g", "Grams", 0.001),
      linear("kg", "Kilograms", 1),
      linear("oz", "Ounces", 0.028349523125),
      linear("lb", "Pounds", 0.45359237),
    ],
  },
  {
    id: "volume",
    label: "Volume",
    units: [
      linear("ml", "Milliliters", 0.001),
      linear("l", "Liters", 1),
      linear("tsp", "Teaspoons", 0.00492892159375),
      linear("tbsp", "Tablespoons", 0.01478676478125),
      linear("cup", "Cups", 0.2365882365),
      linear("pt", "Pints", 0.473176473),
      linear("qt", "Quarts", 0.946352946),
      linear("gal", "Gallons", 3.785411784),
    ],
  },
  {
    id: "temp",
    label: "Temperature",
    units: [
      { id: "c", label: "Celsius", toBase: (n) => n, fromBase: (n) => n },
      { id: "f", label: "Fahrenheit", toBase: (n) => ((n - 32) * 5) / 9, fromBase: (n) => (n * 9) / 5 + 32 },
      { id: "k", label: "Kelvin", toBase: (n) => n - 273.15, fromBase: (n) => n + 273.15 },
    ],
  },
];

export default function Converter() {
  const [groupId, setGroupId] = useState(GROUPS[0].id);
  const group = GROUPS.find((item) => item.id === groupId) ?? GROUPS[0];
  const [fromId, setFromId] = useState(group.units[2]?.id ?? group.units[0].id);
  const [toId, setToId] = useState(group.units[5]?.id ?? group.units[1].id);
  const [value, setValue] = useState("1");

  const from = group.units.find((unit) => unit.id === fromId) ?? group.units[0];
  const to = group.units.find((unit) => unit.id === toId) ?? group.units[1] ?? group.units[0];
  const result = useMemo(() => {
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    return String(Number(to.fromBase(from.toBase(n)).toPrecision(8)));
  }, [from, to, value]);

  function changeGroup(next: string) {
    const selected = GROUPS.find((item) => item.id === next) ?? GROUPS[0];
    setGroupId(selected.id);
    setFromId(selected.units[0].id);
    setToId(selected.units[1]?.id ?? selected.units[0].id);
  }

  return (
    <div className="tool-pane">
      <label className="field">
        Measure
        <select value={group.id} onChange={(e) => changeGroup(e.target.value)}>
          {GROUPS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Amount
        <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" />
      </label>
      <div className="field-row">
        <label className="field">
          From
          <select value={from.id} onChange={(e) => setFromId(e.target.value)}>
            {group.units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          To
          <select value={to.id} onChange={(e) => setToId(e.target.value)}>
            {group.units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="result">
        {result ? `${result} ${to.label.toLowerCase()}` : "Enter a number."}
      </p>
    </div>
  );
}
