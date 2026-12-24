import { useMemo, useState } from "react";
import { loadJSON, saveJSON } from "../offline/storage";
import { ChessMove, ChessState, PIECE_GLYPH, applyChess, chessStatus, legalMoves, startChess } from "./chess";

const KEY = "nestbox.chess";

export default function ChessGame() {
  const [state, setState] = useState<ChessState>(() => loadJSON(KEY, startChess()));
  const [selected, setSelected] = useState<number | null>(null);
  const moves = useMemo(() => (selected === null ? [] : legalMoves(state, selected)), [selected, state]);
  const targets = new Set(moves.map((move) => move.to));

  function commit(next: ChessState) {
    setState(next);
    saveJSON(KEY, next);
    setSelected(null);
  }

  function click(sq: number) {
    if (selected !== null && targets.has(sq)) {
      const options = moves.filter((move) => move.to === sq);
      const move: ChessMove = options.find((item) => item.promo === "q") ?? options[0];
      commit(applyChess(state, move));
      return;
    }
    const piece = state.board[sq];
    setSelected(piece && piece.color === state.turn ? sq : null);
  }

  return (
    <div className="game-pane">
      <div className="game-bar">
        <p>{chessStatus(state)}</p>
        <button
          type="button"
          className="chip"
          onClick={() => {
            const next = startChess();
            commit(next);
          }}
        >
          New game
        </button>
      </div>
      <div className="board chess-board">
        {state.board.map((piece, sq) => {
          const dark = (Math.floor(sq / 8) + (sq % 8)) % 2 === 1;
          return (
            <button
              key={sq}
              type="button"
              className={`square ${dark ? "dark" : "light"} ${selected === sq ? "selected" : ""} ${targets.has(sq) ? "target" : ""}`}
              onClick={() => click(sq)}
            >
              {piece ? PIECE_GLYPH[piece.color][piece.type] : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}
