import '@testing-library/jest-dom/vitest';

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FileManagerProvider } from '../../src/context/FileManagerContext';
import { TelemetryProvider } from '../../src/context/TelemetryContext';
import type { RGBAImage } from '../../src/engines/image/ImageEngine';
import { InMemoryFilesRepository } from '../../src/persistence/InMemoryFilesRepository';
import type { ImageDecoder } from '../../src/services/FileService';
import { FileManagerView } from '../../src/views/FileManagerView';

function makeImage(w: number, h: number, fill = 0x80): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4).fill(fill);
  return { width: w, height: h, data };
}

const stubDecoder: ImageDecoder = async () => makeImage(4, 4);

function renderView(opts: { decoder?: ImageDecoder; ensureWasm?: () => Promise<void> } = {}) {
  const repo = new InMemoryFilesRepository();
  const ensureWasm = opts.ensureWasm ?? (async () => undefined);
  return {
    repo,
    ...render(
      <TelemetryProvider repository={null}>
        <FileManagerProvider
          repo={repo}
          decodeImage={opts.decoder ?? stubDecoder}
          ensureWasm={ensureWasm}
        >
          <FileManagerView />
        </FileManagerProvider>
      </TelemetryProvider>,
    ),
  };
}

async function uploadViaInput(user: ReturnType<typeof userEvent.setup>, file: File) {
  const input = screen.getByTestId('file-input') as HTMLInputElement;
  await user.upload(input, file);
}

describe('FileManagerView — integration', () => {
  beforeEach(() => {
    // jsdom's File/createImageBitmap: we're using a stub decoder for filter
    // work; the view's original-canvas render silently skips when
    // createImageBitmap is absent.
  });
  afterEach(() => {
    cleanup();
  });

  it('renders with empty state when no files are stored', async () => {
    renderView();
    expect(await screen.findByText(/no files yet/i)).toBeTruthy();
  });

  it('uploads a file, shows it in the grid, and displays the SHA prefix', async () => {
    const user = userEvent.setup();
    renderView();
    const file = new File([new Uint8Array([1, 2, 3, 4]).slice()], 'alpha.png', {
      type: 'image/png',
    });
    await uploadViaInput(user, file);
    await waitFor(() => {
      expect(screen.getByText('alpha.png')).toBeTruthy();
    });
    // SHA-256 of [1,2,3,4] begins with 9f64a747
    expect(screen.getByText(/9f64a747/)).toBeTruthy();
  });

  it('flags a duplicate re-upload and does not add a second grid entry', async () => {
    const user = userEvent.setup();
    renderView();
    const first = new File([new Uint8Array([1, 2, 3, 4]).slice()], 'alpha.png', {
      type: 'image/png',
    });
    const second = new File([new Uint8Array([1, 2, 3, 4]).slice()], 'alpha-copy.png', {
      type: 'image/png',
    });
    await uploadViaInput(user, first);
    await waitFor(() => expect(screen.getByText('alpha.png')).toBeTruthy());
    await uploadViaInput(user, second);
    await waitFor(() => expect(screen.getByText(/duplicate detected/i)).toBeTruthy());
    // Still exactly one card.
    const grid = screen.getByRole('region', { name: /files/i });
    expect(within(grid).queryByText('alpha.png')).toBeTruthy();
    expect(within(grid).queryByText('alpha-copy.png')).toBeNull();
  });

  it('opens the viewer on click and applies the selected filter', async () => {
    const user = userEvent.setup();
    const decoder = vi.fn<ImageDecoder>(async () => makeImage(2, 2));
    renderView({ decoder });
    const file = new File([new Uint8Array([9, 9, 9]).slice()], 'bravo.png', {
      type: 'image/png',
    });
    await uploadViaInput(user, file);
    await waitFor(() => expect(screen.getByText('bravo.png')).toBeTruthy());
    await user.click(screen.getByText('bravo.png'));
    // Viewer opens
    await waitFor(() => expect(screen.getByTestId('canvas-filtered')).toBeTruthy());
    await user.click(screen.getByRole('button', { name: /apply filter/i }));
    await waitFor(() => expect(decoder).toHaveBeenCalled());
  });

  it('deletes a file and clears the selection', async () => {
    const user = userEvent.setup();
    renderView();
    const file = new File([new Uint8Array([2, 2]).slice()], 'c.png', {
      type: 'image/png',
    });
    await uploadViaInput(user, file);
    await waitFor(() => expect(screen.getByText('c.png')).toBeTruthy());
    await user.click(screen.getByText('c.png'));
    await user.click(screen.getByRole('button', { name: /delete c\.png/i }));
    await waitFor(() => expect(screen.getByText(/no files yet/i)).toBeTruthy());
  });

  it('toggling to Wasm awaits the ensureWasm hook', async () => {
    const user = userEvent.setup();
    let resolveInit!: () => void;
    const initPromise = new Promise<void>((resolve) => {
      resolveInit = resolve;
    });
    renderView({ ensureWasm: () => initPromise });
    await user.click(screen.getByRole('radio', { name: /WebAssembly/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/loading wasm/i);
    resolveInit();
    await waitFor(() => {
      expect(screen.queryByText(/loading wasm/i)).toBeNull();
    });
  });

  it('sort controls reorder the grid', async () => {
    const user = userEvent.setup();
    renderView();
    const a = new File([new Uint8Array([1]).slice()], 'zebra.png', { type: 'image/png' });
    const b = new File([new Uint8Array([2]).slice()], 'apple.png', { type: 'image/png' });
    const c = new File([new Uint8Array([3]).slice()], 'mango.png', { type: 'image/png' });
    await uploadViaInput(user, a);
    await uploadViaInput(user, b);
    await uploadViaInput(user, c);
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3));
    // Switch to sort by name asc
    await user.selectOptions(screen.getByLabelText(/sort key/i), 'name');
    await user.selectOptions(screen.getByLabelText(/sort direction/i), 'asc');
    const articles = screen.getAllByRole('article');
    const names = articles.map((el) => within(el).getByRole('heading').textContent);
    expect(names).toEqual(['apple.png', 'mango.png', 'zebra.png']);
  });
});
