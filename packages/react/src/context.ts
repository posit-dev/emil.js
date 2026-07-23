/**
 * The deck context (react.md §2). `<Deck>` provides it in deck mode; children
 * read the current index/step/total and drive navigation via `useEmilDeck()`.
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
}

export const DeckContext = createContext<EmilDeckContext | null>(null);

/** Access the enclosing `<Deck>`'s navigation state and controls. */
export function useEmilDeck(): EmilDeckContext {
  const ctx = useContext(DeckContext);
  if (!ctx) {
    throw new Error('useEmilDeck must be used within a <Deck>');
  }
  return ctx;
}
