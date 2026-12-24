import { useMemo, useState } from "react";

type Strength = "6" | "8.25";

const DROPS: Record<Strength, { clear: { gal: number; liter: number }; cloudy: { gal: number; liter: number } }> = {
  "6": { clear: { gal: 8, liter: 2 }, cloudy: { gal: 16, liter: 4 } },
  "8.25": { clear: { gal: 6, liter: 2 }, cloudy: { gal: 12, liter: 4 } },
};

export default function Water() {
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<"gal" | "liter">("gal");
  const [clarity, setClarity] = useState<"clear" | "cloudy">("clear");
  const [strength, setStrength] = useState<Strength>("6");

  const result = useMemo(() => {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return null;
    const per = DROPS[strength][clarity][unit];
    const drops = n * per;
    const tsp = drops / 80;
    return { drops, tsp };
  }, [amount, unit, clarity, strength]);

  return (
    <div className="tool-pane">
      <p className="lede">
        Use unscented household bleach. Let the water stand 30 minutes. It should smell slightly of chlorine. If it does
        not, repeat the dose and wait 15 more minutes.
      </p>
      <label className="field">
        Amount
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
      </label>
      <div className="field-row">
        <label className="field">
          Unit
          <select value={unit} onChange={(e) => setUnit(e.target.value as "gal" | "liter")}>
            <option value="gal">Gallons</option>
            <option value="liter">Liters</option>
          </select>
        </label>
        <label className="field">
          Water
          <select value={clarity} onChange={(e) => setClarity(e.target.value as "clear" | "cloudy")}>
            <option value="clear">Clear</option>
            <option value="cloudy">Cloudy</option>
          </select>
        </label>
        <label className="field">
          Bleach
          <select value={strength} onChange={(e) => setStrength(e.target.value as Strength)}>
            <option value="6">5% to 6%</option>
            <option value="8.25">8.25%</option>
          </select>
        </label>
      </div>
      {result ? (
        <p className="result">
          Add {Number(result.drops.toPrecision(4))} drops
          {result.tsp >= 0.125 ? ` (about ${Number(result.tsp.toPrecision(3))} teaspoon)` : ""}.
        </p>
      ) : (
        <p className="result">Enter an amount greater than zero.</p>
      )}
    </div>
  );
}
