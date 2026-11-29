import raw from "./cartas.json";

export type CardType =
  | "completaLaFrase"
  | "loPrimeroQueViene"
  | "dichosYMitos"
  | "papasTiosYTias";

export type Card = {
  id: string;
  type: CardType;
  prompt: string;
};

/** 0 = sin cronómetro (host cierra / avanza a mano). */
export const TIMER_CHOICES = [0, 15, 20, 25, 30] as const;
export const DEFAULT_TIMER_SECONDS = 25;
/** Grace after timer hits 0 so late POSTs still land. */
export const ANSWER_GRACE_MS = 2000;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const ROUNDS = 15;

/** Preferred per-category counts for a 15-round deck (~4+4+4+3). */
export const DECK_QUOTAS: Record<CardType, number> = {
  completaLaFrase: 4,
  loPrimeroQueViene: 4,
  dichosYMitos: 4,
  papasTiosYTias: 3,
};

export const CARD_TYPES: CardType[] = [
  "completaLaFrase",
  "loPrimeroQueViene",
  "dichosYMitos",
  "papasTiosYTias",
];

const TYPE_LABELS: Record<CardType, string> = {
  completaLaFrase:
    (raw.categoryLabels?.completaLaFrase as string | undefined) ??
    "Completa la frase",
  loPrimeroQueViene:
    (raw.categoryLabels?.loPrimeroQueViene as string | undefined) ??
    "Lo primero que viene a la mente",
  dichosYMitos:
    (raw.categoryLabels?.dichosYMitos as string | undefined) ??
    "Dichos y mitos de abuelas y tías",
  papasTiosYTias:
    (raw.categoryLabels?.papasTiosYTias as string | undefined) ??
    "Cosas de papás, tíos y tías con un varón",
};

type RawItem = { id: string; prompt: string };

function catalog(): Card[] {
  const out: Card[] = [];
  for (const type of CARD_TYPES) {
    const items = (raw as Record<string, unknown>)[type];
    if (!Array.isArray(items)) continue;
    for (const item of items as RawItem[]) {
      out.push({ id: item.id, type, prompt: item.prompt });
    }
  }
  return out;
}

const ALL = catalog();
const BY_ID = new Map(ALL.map((c) => [c.id, c]));

export function getCardById(id: string): Card | undefined {
  return BY_ID.get(id);
}

export function typeLabel(type: CardType): string {
  return TYPE_LABELS[type];
}

/** No forced A/B choices in the current deck — all free text. */
export function isChoiceCard(_card: Card): boolean {
  return false;
}

/** Trim, lowercase, strip accents for free-text grouping. */
export function normalizeAnswer(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ");
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function pickN<T>(items: T[], n: number): T[] {
  const copy = [...items];
  shuffleInPlace(copy);
  return copy.slice(0, Math.min(n, copy.length));
}

/**
 * Build a 15-card deck with balanced sampling across the 4 categories
 * (default quotas 4+4+4+3, clamped to pool size; leftover slots filled
 * from remaining cards by largest leftover pool).
 */
export function buildDeck(): string[] {
  const byType: Record<CardType, Card[]> = {
    completaLaFrase: [],
    loPrimeroQueViene: [],
    dichosYMitos: [],
    papasTiosYTias: [],
  };
  for (const card of ALL) {
    byType[card.type].push(card);
  }

  const picked: Card[] = [];
  const remaining: Record<CardType, Card[]> = {
    completaLaFrase: [],
    loPrimeroQueViene: [],
    dichosYMitos: [],
    papasTiosYTias: [],
  };

  for (const type of CARD_TYPES) {
    const quota = Math.min(DECK_QUOTAS[type], byType[type].length);
    const chosen = pickN(byType[type], quota);
    picked.push(...chosen);
    const chosenIds = new Set(chosen.map((c) => c.id));
    remaining[type] = byType[type].filter((c) => !chosenIds.has(c.id));
  }

  while (picked.length < ROUNDS) {
    const candidates = CARD_TYPES.filter((t) => remaining[t].length > 0).sort(
      (a, b) => remaining[b].length - remaining[a].length,
    );
    if (candidates.length === 0) break;
    const type = candidates[0]!;
    const next = pickN(remaining[type], 1)[0];
    if (!next) break;
    picked.push(next);
    remaining[type] = remaining[type].filter((c) => c.id !== next.id);
  }

  shuffleInPlace(picked);
  return picked.slice(0, ROUNDS).map((c) => c.id);
}

export type PublicCard = {
  id: string;
  type: CardType;
  typeLabel: string;
  prompt: string;
};

export function toPublicCard(card: Card): PublicCard {
  return {
    id: card.id,
    type: card.type,
    typeLabel: typeLabel(card.type),
    prompt: card.prompt,
  };
}
