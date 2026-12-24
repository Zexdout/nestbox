import { useState } from "react";
import { loadJSON, saveJSON } from "../offline/storage";
import {
  Card,
  SolitaireState,
  canStackFoundation,
  canStackTableau,
  drawStock,
  isRed,
  rankLabel,
  solitaireWon,
  startSolitaire,
} from "./solitaire";

const KEY = "nestbox.solitaire";

type Pick =
  | { from: "waste" }
  | { from: "foundation"; pile: number }
  | { from: "tableau"; pile: number; index: number };

export default function SolitaireGame() {
  const [state, setState] = useState<SolitaireState>(() => loadJSON(KEY, startSolitaire()));
  const [pick, setPick] = useState<Pick | null>(null);

  function commit(next: SolitaireState) {
    setState(next);
    saveJSON(KEY, next);
    setPick(null);
  }

  function selectedCards(): Card[] {
    if (!pick) return [];
    if (pick.from === "waste") return state.waste.slice(-1);
    if (pick.from === "foundation") return state.foundations[pick.pile].slice(-1);
    return state.tableau[pick.pile].slice(pick.index);
  }

  function removePick(next: SolitaireState) {
    if (!pick) return next;
    if (pick.from === "waste") return { ...next, waste: next.waste.slice(0, -1) };
    if (pick.from === "foundation") {
      const foundations = next.foundations.map((pile, i) => (i === pick.pile ? pile.slice(0, -1) : pile));
      return { ...next, foundations };
    }
    const tableau = next.tableau.map((pile, i) => {
      if (i !== pick.pile) return pile;
      const cards = pile.slice(0, pick.index);
      if (cards.length > 0 && !cards[cards.length - 1].faceUp) {
        cards[cards.length - 1] = { ...cards[cards.length - 1], faceUp: true };
      }
      return cards;
    });
    return { ...next, tableau };
  }

  function moveToFoundation(pile: number) {
    const cards = selectedCards();
    if (cards.length !== 1 || !canStackFoundation(cards[0], state.foundations[pile])) return;
    const next = removePick(state);
    const foundations = next.foundations.map((item, i) => (i === pile ? [...item, cards[0]] : item));
    commit({ ...next, foundations });
  }

  function moveToTableau(pile: number) {
    const cards = selectedCards();
    if (cards.length === 0 || !canStackTableau(cards[0], state.tableau[pile][state.tableau[pile].length - 1])) return;
    const next = removePick(state);
    const tableau = next.tableau.map((item, i) => (i === pile ? [...item, ...cards] : item));
    commit({ ...next, tableau });
  }

  function clickCard(next: Pick, card: Card | undefined) {
    if (!card?.faceUp) return;
    if (pick) {
      if (next.from === "foundation") moveToFoundation(next.pile);
      if (next.from === "tableau") moveToTableau(next.pile);
      return;
    }
    setPick(next);
  }

  return (
    <div className="game-pane solitaire">
      <div className="game-bar">
        <p>{solitaireWon(state) ? "You won" : "Klondike"}</p>
        <button type="button" className="chip" onClick={() => commit(startSolitaire(state.draw))}>
          New game
        </button>
      </div>
      <div className="solitaire-top">
        <button type="button" className="playing-card back" onClick={() => commit(drawStock(state))}>
          {state.stock.length > 0 ? state.stock.length : "↻"}
        </button>
        <button
          type="button"
          className={`playing-card ${pick?.from === "waste" ? "selected" : ""} ${state.waste.length ? "" : "empty"}`}
          onClick={() => clickCard({ from: "waste" }, state.waste[state.waste.length - 1])}
        >
          {state.waste.length ? face(state.waste[state.waste.length - 1]) : ""}
        </button>
        {state.foundations.map((pile, i) => (
          <button
            key={i}
            type="button"
            className={`playing-card ${pick?.from === "foundation" && pick.pile === i ? "selected" : ""} ${pile.length ? "" : "empty"}`}
            onClick={() => (pick ? moveToFoundation(i) : clickCard({ from: "foundation", pile: i }, pile[pile.length - 1]))}
          >
            {pile.length ? face(pile[pile.length - 1]) : "A"}
          </button>
        ))}
      </div>
      <div className="solitaire-table">
        {state.tableau.map((pile, pileIndex) => (
          <div key={pileIndex} className="solitaire-pile">
            {pile.length === 0 ? (
              <button type="button" className="playing-card empty" onClick={() => moveToTableau(pileIndex)}>
                K
              </button>
            ) : (
              pile.map((card, index) => (
                <button
                  key={card.id}
                  type="button"
                  className={`playing-card stacked ${card.faceUp ? "" : "back"} ${isRed(card.suit) ? "red" : ""} ${
                    pick?.from === "tableau" && pick.pile === pileIndex && index >= pick.index ? "selected" : ""
                  }`}
                  style={{ top: `${index * 1.15}rem` }}
                  onClick={() =>
                    card.faceUp
                      ? clickCard({ from: "tableau", pile: pileIndex, index }, card)
                      : undefined
                  }
                >
                  {card.faceUp ? face(card) : ""}
                </button>
              ))
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function face(card: Card) {
  return `${rankLabel(card.rank)}${card.suit}`;
}
