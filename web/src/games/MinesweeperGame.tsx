import { useMemo, useState } from "react";

const SIZE = 9;
const MINES = 10;

type Cell = { mine: boolean; open: boolean; flag: boolean; near: number };

function emptyBoard(): Cell[] {
  return Array.from({ length: SIZE * SIZE }, () => ({ mine: false, open: false, flag: false, near: 0 }));
}

function neighbors(sq: number) {
  const r = Math.floor(sq / SIZE);
  const c = sq % SIZE;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) out.push(rr * SIZE + cc);
    }
  }
  return out;
}

function plant(safe: number) {
  const board = emptyBoard();
  let placed = 0;
  while (placed < MINES) {
    const sq = Math.floor(Math.random() * board.length);
    if (sq === safe || board[sq].mine) continue;
    board[sq].mine = true;
    placed += 1;
  }
  for (let sq = 0; sq < board.length; sq += 1) {
    board[sq].near = neighbors(sq).filter((n) => board[n].mine).length;
  }
  return board;
}

function reveal(board: Cell[], start: number) {
  const next = board.map((cell) => ({ ...cell }));
  const stack = [start];
  while (stack.length > 0) {
    const sq = stack.pop();
    if (sq === undefined) break;
    const cell = next[sq];
    if (cell.open || cell.flag) continue;
    cell.open = true;
    if (!cell.mine && cell.near === 0) stack.push(...neighbors(sq));
  }
  return next;
}

export default function MinesweeperGame() {
  const [board, setBoard] = useState<Cell[]>(emptyBoard);
  const [started, setStarted] = useState(false);
  const [dead, setDead] = useState(false);
  const [flagMode, setFlagMode] = useState(false);
  const flags = board.filter((cell) => cell.flag).length;
  const won = useMemo(() => started && !dead && board.every((cell) => cell.mine || cell.open), [board, dead, started]);

  function reset() {
    setBoard(emptyBoard());
    setStarted(false);
    setDead(false);
  }

  function open(sq: number) {
    if (dead || won) return;
    let current = board;
    if (!started) {
      current = plant(sq);
      setStarted(true);
    }
    const cell = current[sq];
    if (cell.flag || cell.open) return;
    if (cell.mine) {
      setBoard(current.map((item) => (item.mine ? { ...item, open: true } : item)));
      setDead(true);
      return;
    }
    setBoard(reveal(current, sq));
  }

  function flag(sq: number) {
    if (dead || won || board[sq].open) return;
    setBoard(board.map((cell, i) => (i === sq ? { ...cell, flag: !cell.flag } : cell)));
  }

  return (
    <div className="game-pane">
      <div className="game-bar">
        <p>{dead ? "Mine" : won ? "Cleared" : `${MINES - flags} mines left`}</p>
        <div className="chip-row">
          <button type="button" className={flagMode ? "chip active" : "chip"} onClick={() => setFlagMode((value) => !value)}>
            Flag
          </button>
          <button type="button" className="chip" onClick={reset}>
            New game
          </button>
        </div>
      </div>
      <div className="mine-board">
        {board.map((cell, sq) => (
          <button
            key={sq}
            type="button"
            className={`mine-cell ${cell.open ? "open" : ""} ${cell.open && cell.mine ? "boom" : ""}`}
            onClick={() => (flagMode ? flag(sq) : open(sq))}
            onContextMenu={(event) => {
              event.preventDefault();
              flag(sq);
            }}
          >
            {cell.open ? (cell.mine ? "✹" : cell.near || "") : cell.flag ? "⚑" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
