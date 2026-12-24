export type CheckColor = "w" | "b";
export type Man = { color: CheckColor; king: boolean };
export type CheckMove = { from: number; to: number; captures: number[] };

export type CheckersState = {
  board: (Man | null)[];
  turn: CheckColor;
};

export function startCheckers(): CheckersState {
  const board: (Man | null)[] = Array(64).fill(null);
  for (let sq = 0; sq < 64; sq += 1) {
    const r = Math.floor(sq / 8);
    const c = sq % 8;
    if ((r + c) % 2 === 0) continue;
    if (r < 3) board[sq] = { color: "b", king: false };
    if (r > 4) board[sq] = { color: "w", king: false };
  }
  return { board, turn: "w" };
}

function onBoard(r: number, c: number) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function dirs(man: Man): [number, number][] {
  if (man.king) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  return man.color === "w" ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
}

function jumpsFrom(board: (Man | null)[], from: number, man: Man, path: number[] = []): CheckMove[] {
  const r = Math.floor(from / 8);
  const c = from % 8;
  const found: CheckMove[] = [];
  for (const [dr, dc] of dirs(man)) {
    const mr = r + dr;
    const mc = c + dc;
    const lr = r + dr * 2;
    const lc = c + dc * 2;
    if (!onBoard(lr, lc)) continue;
    const mid = mr * 8 + mc;
    const land = lr * 8 + lc;
    const victim = board[mid];
    if (!victim || victim.color === man.color || board[land] || path.includes(mid)) continue;
    const nextBoard = board.slice();
    nextBoard[from] = null;
    nextBoard[mid] = null;
    const crowned = man.king || (man.color === "w" && lr === 0) || (man.color === "b" && lr === 7);
    const nextMan = { color: man.color, king: crowned };
    nextBoard[land] = nextMan;
    const further = crowned && !man.king ? [] : jumpsFrom(nextBoard, land, nextMan, [...path, mid]);
    if (further.length === 0) found.push({ from: path.length ? path[0] : from, to: land, captures: [...path, mid] });
    else found.push(...further.map((move) => ({ ...move, from: path.length ? move.from : from })));
  }
  return found;
}

export function checkersMoves(state: CheckersState): CheckMove[] {
  const jumps: CheckMove[] = [];
  const steps: CheckMove[] = [];
  state.board.forEach((man, from) => {
    if (!man || man.color !== state.turn) return;
    jumps.push(...jumpsFrom(state.board, from, man).map((move) => ({ ...move, from })));
    const r = Math.floor(from / 8);
    const c = from % 8;
    for (const [dr, dc] of dirs(man)) {
      const rr = r + dr;
      const cc = c + dc;
      if (!onBoard(rr, cc)) continue;
      const to = rr * 8 + cc;
      if (!state.board[to]) steps.push({ from, to, captures: [] });
    }
  });
  return jumps.length > 0 ? jumps : steps;
}

export function applyCheckers(state: CheckersState, move: CheckMove): CheckersState {
  const board = state.board.slice();
  const man = board[move.from];
  if (!man) return state;
  board[move.from] = null;
  for (const cap of move.captures) board[cap] = null;
  const row = Math.floor(move.to / 8);
  board[move.to] = { color: man.color, king: man.king || (man.color === "w" && row === 0) || (man.color === "b" && row === 7) };
  return { board, turn: state.turn === "w" ? "b" : "w" };
}

export function checkersStatus(state: CheckersState) {
  if (checkersMoves(state).length === 0) return state.turn === "w" ? "Black wins" : "White wins";
  return state.turn === "w" ? "White to move" : "Black to move";
}
