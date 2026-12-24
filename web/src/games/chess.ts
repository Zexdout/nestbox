export type Color = "w" | "b";
export type PieceType = "k" | "q" | "r" | "b" | "n" | "p";
export type Piece = { type: PieceType; color: Color };
export type Square = number;

export type ChessState = {
  board: (Piece | null)[];
  turn: Color;
  castle: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  ep: Square | null;
};

export type ChessMove = { from: Square; to: Square; promo?: PieceType };

const START = "rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR";

export function startChess(): ChessState {
  const board = START.split("").map((ch) => {
    if (ch === ".") return null;
    const color: Color = ch === ch.toUpperCase() ? "w" : "b";
    return { type: ch.toLowerCase() as PieceType, color };
  });
  return { board, turn: "w", castle: { wK: true, wQ: true, bK: true, bQ: true }, ep: null };
}

function row(sq: Square) {
  return Math.floor(sq / 8);
}
function col(sq: Square) {
  return sq % 8;
}
function onBoard(r: number, c: number) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}
function at(r: number, c: number) {
  return r * 8 + c;
}
function enemy(color: Color): Color {
  return color === "w" ? "b" : "w";
}

function attacked(state: ChessState, sq: Square, by: Color) {
  const r = row(sq);
  const c = col(sq);
  const pawnDir = by === "w" ? 1 : -1;
  for (const dc of [-1, 1]) {
    const rr = r + pawnDir;
    const cc = c + dc;
    if (onBoard(rr, cc)) {
      const piece = state.board[at(rr, cc)];
      if (piece?.color === by && piece.type === "p") return true;
    }
  }
  for (const [dr, dc] of [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ]) {
    const rr = r + dr;
    const cc = c + dc;
    if (!onBoard(rr, cc)) continue;
    const piece = state.board[at(rr, cc)];
    if (piece?.color === by && piece.type === "n") return true;
  }
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const rr = r + dr;
      const cc = c + dc;
      if (!onBoard(rr, cc)) continue;
      const piece = state.board[at(rr, cc)];
      if (piece?.color === by && piece.type === "k") return true;
    }
  }
  const rays: [number, number, PieceType[]][] = [
    [-1, 0, ["r", "q"]],
    [1, 0, ["r", "q"]],
    [0, -1, ["r", "q"]],
    [0, 1, ["r", "q"]],
    [-1, -1, ["b", "q"]],
    [-1, 1, ["b", "q"]],
    [1, -1, ["b", "q"]],
    [1, 1, ["b", "q"]],
  ];
  for (const [dr, dc, types] of rays) {
    let rr = r + dr;
    let cc = c + dc;
    while (onBoard(rr, cc)) {
      const piece = state.board[at(rr, cc)];
      if (piece) {
        if (piece.color === by && types.includes(piece.type)) return true;
        break;
      }
      rr += dr;
      cc += dc;
    }
  }
  return false;
}

function kingSquare(state: ChessState, color: Color) {
  return state.board.findIndex((piece) => piece?.color === color && piece.type === "k");
}

export function inCheck(state: ChessState, color: Color) {
  const king = kingSquare(state, color);
  return king >= 0 && attacked(state, king, enemy(color));
}

function slide(state: ChessState, from: Square, dirs: [number, number][], moves: ChessMove[]) {
  const piece = state.board[from];
  if (!piece) return;
  for (const [dr, dc] of dirs) {
    let r = row(from) + dr;
    let c = col(from) + dc;
    while (onBoard(r, c)) {
      const to = at(r, c);
      const target = state.board[to];
      if (!target) moves.push({ from, to });
      else {
        if (target.color !== piece.color) moves.push({ from, to });
        break;
      }
      r += dr;
      c += dc;
    }
  }
}

function pseudoMoves(state: ChessState, from: Square): ChessMove[] {
  const piece = state.board[from];
  if (!piece || piece.color !== state.turn) return [];
  const moves: ChessMove[] = [];
  const r = row(from);
  const c = col(from);
  if (piece.type === "p") {
    const dir = piece.color === "w" ? -1 : 1;
    const start = piece.color === "w" ? 6 : 1;
    const promoRank = piece.color === "w" ? 0 : 7;
    const one = at(r + dir, c);
    if (onBoard(r + dir, c) && !state.board[one]) {
      if (r + dir === promoRank) {
        for (const promo of ["q", "r", "b", "n"] as PieceType[]) moves.push({ from, to: one, promo });
      } else {
        moves.push({ from, to: one });
        const two = at(r + dir * 2, c);
        if (r === start && !state.board[two]) moves.push({ from, to: two });
      }
    }
    for (const dc of [-1, 1]) {
      if (!onBoard(r + dir, c + dc)) continue;
      const to = at(r + dir, c + dc);
      const target = state.board[to];
      if ((target && target.color !== piece.color) || state.ep === to) {
        if (r + dir === promoRank) {
          for (const promo of ["q", "r", "b", "n"] as PieceType[]) moves.push({ from, to, promo });
        } else {
          moves.push({ from, to });
        }
      }
    }
  } else if (piece.type === "n") {
    for (const [dr, dc] of [
      [-2, -1],
      [-2, 1],
      [-1, -2],
      [-1, 2],
      [1, -2],
      [1, 2],
      [2, -1],
      [2, 1],
    ]) {
      if (!onBoard(r + dr, c + dc)) continue;
      const to = at(r + dr, c + dc);
      const target = state.board[to];
      if (!target || target.color !== piece.color) moves.push({ from, to });
    }
  } else if (piece.type === "k") {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        if (!onBoard(r + dr, c + dc)) continue;
        const to = at(r + dr, c + dc);
        const target = state.board[to];
        if (!target || target.color !== piece.color) moves.push({ from, to });
      }
    }
    const home = piece.color === "w" ? 60 : 4;
    if (from === home && !inCheck(state, piece.color)) {
      const kingSide = piece.color === "w" ? state.castle.wK : state.castle.bK;
      const queenSide = piece.color === "w" ? state.castle.wQ : state.castle.bQ;
      if (kingSide && !state.board[home + 1] && !state.board[home + 2] && !attacked(state, home + 1, enemy(piece.color)) && !attacked(state, home + 2, enemy(piece.color))) {
        moves.push({ from, to: home + 2 });
      }
      if (
        queenSide &&
        !state.board[home - 1] &&
        !state.board[home - 2] &&
        !state.board[home - 3] &&
        !attacked(state, home - 1, enemy(piece.color)) &&
        !attacked(state, home - 2, enemy(piece.color))
      ) {
        moves.push({ from, to: home - 2 });
      }
    }
  } else if (piece.type === "r") {
    slide(state, from, [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ], moves);
  } else if (piece.type === "b") {
    slide(state, from, [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ], moves);
  } else if (piece.type === "q") {
    slide(state, from, [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ], moves);
  }
  return moves;
}

export function applyChess(state: ChessState, move: ChessMove): ChessState {
  const board = state.board.slice();
  const piece = board[move.from];
  if (!piece) return state;
  const captured = board[move.to];
  board[move.to] = move.promo ? { type: move.promo, color: piece.color } : piece;
  board[move.from] = null;
  if (piece.type === "p" && state.ep === move.to && !captured) {
    const cap = piece.color === "w" ? move.to + 8 : move.to - 8;
    board[cap] = null;
  }
  if (piece.type === "k" && Math.abs(move.to - move.from) === 2) {
    if (move.to > move.from) {
      board[move.from + 1] = board[move.from + 3];
      board[move.from + 3] = null;
    } else {
      board[move.from - 1] = board[move.from - 4];
      board[move.from - 4] = null;
    }
  }
  const castle = { ...state.castle };
  if (piece.type === "k" && piece.color === "w") {
    castle.wK = false;
    castle.wQ = false;
  }
  if (piece.type === "k" && piece.color === "b") {
    castle.bK = false;
    castle.bQ = false;
  }
  if (move.from === 63 || move.to === 63) castle.wK = false;
  if (move.from === 56 || move.to === 56) castle.wQ = false;
  if (move.from === 7 || move.to === 7) castle.bK = false;
  if (move.from === 0 || move.to === 0) castle.bQ = false;
  let ep: Square | null = null;
  if (piece.type === "p" && Math.abs(move.to - move.from) === 16) ep = (move.to + move.from) / 2;
  return { board, turn: enemy(state.turn), castle, ep };
}

export function legalMoves(state: ChessState, from?: Square) {
  const squares = from === undefined ? state.board.map((_, i) => i) : [from];
  const moves: ChessMove[] = [];
  for (const sq of squares) {
    for (const move of pseudoMoves(state, sq)) {
      const next = applyChess(state, move);
      if (!inCheck(next, state.turn)) moves.push(move);
    }
  }
  return moves;
}

export function chessStatus(state: ChessState) {
  const moves = legalMoves(state);
  if (moves.length > 0) return inCheck(state, state.turn) ? "Check" : state.turn === "w" ? "White to move" : "Black to move";
  if (inCheck(state, state.turn)) return state.turn === "w" ? "Black wins" : "White wins";
  return "Stalemate";
}

export const PIECE_GLYPH: Record<Color, Record<PieceType, string>> = {
  w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" },
};
