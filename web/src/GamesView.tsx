import type { GameId } from "./offline/catalog";
import CheckersGame from "./games/CheckersGame";
import ChessGame from "./games/ChessGame";
import MinesweeperGame from "./games/MinesweeperGame";
import SolitaireGame from "./games/SolitaireGame";

export default function GamesView({ id }: { id: GameId }) {
  if (id === "chess") return <ChessGame />;
  if (id === "checkers") return <CheckersGame />;
  if (id === "solitaire") return <SolitaireGame />;
  return <MinesweeperGame />;
}
