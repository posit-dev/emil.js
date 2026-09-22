/**
 * A regression test for a real bug caught only by running the assembled app
 * in an actual browser (not unit tests, which render each editor component
 * pre-wrapped in its own `<Deck>`): components that call `useEmilDeck()`
 * throw "useEmilDeck must be used within a <Deck>" if rendered outside
 * `<Deck>`, and the whole app renders blank. This test exercises the full
 * `<App>` tree the way a browser actually would.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { App } from '../src/App.js';

afterEach(cleanup);

describe('App', () => {
  test('renders without throwing, with the slide nav reachable', () => {
    render(<App />);

    expect(screen.getByText('emil.js editor')).not.toBeNull();
    expect(screen.getByText('Next slide')).not.toBeNull();
  });
});
