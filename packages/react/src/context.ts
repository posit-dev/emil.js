/**
 * The deck context (react.md §2). `<Deck>` provides it; children read the
 * current index/step/total, drive navigation via `useEmilDeck()`, and write
 * back slide edits via `editSlide` (the seam the direct-manipulation editor
 * builds on, DESIGN 5.8). A write-back produces a structurally-updated `Deck`
 * (only the edited slide is a new object) so React reconciles just that slide's
 * subtree, and surfaces it through `<Deck onChange>`.
 */
import { createContext, useContext } from 'react';

export interface EmilDeckContext {
  index: number;
  step: number;
  total: number;
  /** Fragment steps on the current slide. */
  steps: number;
  go(index: number): void;
  next(): void;
  prev(): void;
  nextStep(): void;
  prevStep(): void;
  /** Replace the Markdown body of one slide, reconciling only its subtree. */
  editSlide(index: number, source: string): void;
}

export const DeckContext = createContext<EmilDeckContext | null>(null);

/** Access the enclosing `<Deck>`'s navigation state and edit controls. */
export function useEmilDeck(): EmilDeckContext {
  const ctx = useContext(DeckContext);
  if (!ctx) {
    throw new Error('useEmilDeck must be used within a <Deck>');
  }
  return ctx;
}
