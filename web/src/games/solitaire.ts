export type Suit = "♠" | "♥" | "♦" | "♣";
export type Card = { id: string; rank: number; suit: Suit; faceUp: boolean };

export type SolitaireState = {
  stock: Card[];
  waste: Card[];
  foundations: Card[][];
  tableau: Card[][];
  draw: 1 | 3;
};

const SUITS: Suit[] = ["♠", "♥", "♦", "♣"];

export function rankLabel(rank: number) {
  if (rank === 1) return "A";
  if (rank === 11) return "J";
  if (rank === 12) return "Q";
  if (rank === 13) return "K";
  return String(rank);
}

export function isRed(suit: Suit) {
  return suit === "♥" || suit === "♦";
}

function shuffle(cards: Card[]) {
  const next = cards.slice();
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export function startSolitaire(draw: 1 | 3 = 1): SolitaireState {
  const deck = shuffle(
    SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, i) => ({ id: `${suit}${i + 1}`, rank: i + 1, suit, faceUp: false }))),
  );
  const tableau: Card[][] = [];
  let index = 0;
  for (let pile = 0; pile < 7; pile += 1) {
    const cards = deck.slice(index, index + pile + 1).map((card, i, all) => ({ ...card, faceUp: i === all.length - 1 }));
    tableau.push(cards);
    index += pile + 1;
  }
  return { stock: deck.slice(index), waste: [], foundations: [[], [], [], []], tableau, draw };
}

export function canStackTableau(card: Card, onto: Card | undefined) {
  if (!onto) return card.rank === 13;
  return onto.faceUp && isRed(card.suit) !== isRed(onto.suit) && card.rank === onto.rank - 1;
}

export function canStackFoundation(card: Card, pile: Card[]) {
  if (pile.length === 0) return card.rank === 1;
  const top = pile[pile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

export function drawStock(state: SolitaireState): SolitaireState {
  if (state.stock.length === 0) {
    return { ...state, stock: state.waste.slice().reverse().map((card) => ({ ...card, faceUp: false })), waste: [] };
  }
  const stock = state.stock.slice();
  const waste = state.waste.slice();
  for (let i = 0; i < state.draw && stock.length > 0; i += 1) {
    const card = stock.pop();
    if (card) waste.push({ ...card, faceUp: true });
  }
  return { ...state, stock, waste };
}

export function solitaireWon(state: SolitaireState) {
  return state.foundations.every((pile) => pile.length === 13);
}
