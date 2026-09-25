/**
 * A regression test for a real bug caught only by running the assembled app
 * in an actual browser (not unit tests, which render each editor component
 * pre-wrapped in its own `<Deck>`): components that call `useEmilDeck()`
 * throw "useEmilDeck must be used within a <Deck>" if rendered outside
 * `<Deck>`, and the whole app renders blank. This test exercises the full
 * `<App>` tree the way a browser actually would.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { App } from '../src/App.js';

afterEach(cleanup);

describe('App', () => {
  test('renders without throwing, with the slide nav reachable', () => {
    render(<App />);

    expect(screen.getByText('emil.js editor')).not.toBeNull();
    expect(screen.getByText('Next slide')).not.toBeNull();
  });

  test('the sidebar tab toggle switches between the filmstrip and the element list (#132)', () => {
    render(<App />);

    // The filmstrip's own thumbnail buttons are `aria-label="Slide N"`
    // exactly — distinct from each live slide `<section>`'s own
    // `aria-label="Slide N of M"`, which stays in the DOM either way.
    expect(screen.getAllByLabelText(/^Slide \d+$/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('list', { name: 'Elements' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Elements' }));

    expect(screen.getByRole('list', { name: 'Elements' })).not.toBeNull();
    expect(screen.queryAllByLabelText(/^Slide \d+$/)).toHaveLength(0);

    fireEvent.click(screen.getByRole('tab', { name: 'Slides' }));

    expect(screen.getAllByLabelText(/^Slide \d+$/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('list', { name: 'Elements' })).toBeNull();
  });
});
