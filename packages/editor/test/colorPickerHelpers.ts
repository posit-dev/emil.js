import { fireEvent, screen } from '@testing-library/react';

/** Open the shared `ColorPicker` named `label` and type a hex into its hex field. */
export function pickHex(label: string, hex: string): void {
  fireEvent.click(screen.getByRole('button', { name: label }));
  fireEvent.change(screen.getByLabelText(`${label} hex`), {
    target: { value: hex },
  });
}
