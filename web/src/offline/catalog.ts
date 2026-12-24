export type ToolId =
  | "calculator"
  | "converter"
  | "water"
  | "timer"
  | "notes"
  | "morse"
  | "phonetic";

export type GameId = "chess" | "checkers" | "solitaire" | "minesweeper";

export type OfflineItem<T extends string> = {
  id: T;
  title: string;
  description: string;
};

export const TOOLS: OfflineItem<ToolId>[] = [
  { id: "calculator", title: "Calculator", description: "Add, subtract, multiply, and divide." },
  { id: "converter", title: "Unit converter", description: "Length, mass, volume, temperature, and cooking measures." },
  { id: "water", title: "Water treatment", description: "Unscented bleach drops for clear or cloudy water." },
  { id: "timer", title: "Timer", description: "Countdown and stopwatch." },
  { id: "notes", title: "Notes and checklists", description: "Saved in this browser on this computer." },
  { id: "morse", title: "Morse code", description: "Turn text into Morse, or Morse back into text." },
  { id: "phonetic", title: "Phonetic alphabet", description: "NATO spelling alphabet for radio and phone." },
];

export const GAMES: OfflineItem<GameId>[] = [
  { id: "chess", title: "Chess", description: "Two players on this computer." },
  { id: "checkers", title: "Checkers", description: "Two players on this computer." },
  { id: "solitaire", title: "Solitaire", description: "Klondike solitaire." },
  { id: "minesweeper", title: "Minesweeper", description: "Clear the field without hitting a mine." },
];

export function matchOffline(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return { tools: [] as typeof TOOLS, games: [] as typeof GAMES };
  return {
    tools: TOOLS.filter((item) => `${item.title} ${item.description}`.toLowerCase().includes(q)),
    games: GAMES.filter((item) => `${item.title} ${item.description}`.toLowerCase().includes(q)),
  };
}
