import { useMemo, useState } from "react";
import { loadJSON, saveJSON } from "../offline/storage";
import { CheckersState, applyCheckers, checkersMoves, checkersStatus, startCheckers } from "./checkers";

const KEY = "nestbox.checkers";

export default function CheckersGame() {
  const [state, setState] = useState<CheckersState>(() => loadJSON(KEY, startCheckers()));
  const [selected, setSelected] = useState<number | null>(null);
  const allMoves = useMemo(() => checkersMoves(state), [state]);
  const moves = selected === null ? [] : allMoves.filter((move) => move.from === selected);
  const targets = new Set(moves.map((move) => move.to));

  function commit(next: CheckersState) {
    setState(next);
    saveJSON(KEY, next);
    setSelected(null);
  }

  function click(sq: number) {
    if (selected !== null && targets.has(sq)) {
      const move = moves.find((item) => item.to === sq);
      if (move) commit(applyCheckers(state, move));
      return;
    }
    const man = state.board[sq];
    const canMove = allMoves.some((move) => move.from === sq);
    setSelected(man && man.color === state.turn && canMove ? sq : null);
  }

  return (
    <div className="game-pane">
      <div className="game-bar">
        <p>{checkersStatus(state)}</p>
        <button type="button" className="chip" onClick={() => commit(startCheckers())}>
          New game
        </button>
      </div>
      <div className="board chess-board">
        {state.board.map((man, sq) => {
          const dark = (Math.floor(sq / 8) + (sq % 8)) % 2 === 1;
          return (
            <button
              key={sq}
              type="button"
              className={`square ${dark ? "dark" : "light"} ${selected === sq ? "selected" : ""} ${targets.has(sq) ? "target" : ""}`}
              onClick={() => click(sq)}
            >
              {man ? <span className={`checker ${man.color} ${man.king ? "king" : ""}`} /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
