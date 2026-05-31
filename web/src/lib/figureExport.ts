/**
 * Figure export (Phase 14.1). Serialises a live Recharts SVG into
 *
 *   - SVG (UTF-8 text, well-formed with `xmlns`),
 *   - PNG at 300 DPI with a `pHYs` chunk declaring the physical
 *     pixel density inside the file (so consumers that honour the
 *     chunk render the figure at the intended print size),
 *   - PDF via `svg2pdf.js` → `jsPDF` (vector, ready for
 *     `\includegraphics`).
 *
 * The module is deliberately dependency-light aside from
 * `svg2pdf.js`/`jspdf` — those are non-negotiable for correct PDF
 * output across readers, but all other rasterisation happens via the
 * browser's own canvas and a small hand-rolled `pHYs` injector so
 * the 300 DPI metadata is authoritative.
 */

import { crc32 } from '../persistence/zip';

/**
 * `jsPDF` + `svg2pdf.js` weigh ~220 kB gzipped between them and are
 * only needed the first time the user exports a PDF. We dynamic-import
 * them on demand via `loadPdfToolchain()` so the initial bundle stays
 * lean.
 */
let pdfToolchain: Promise<{ jsPDF: typeof import('jspdf').jsPDF }> | null = null;

function loadPdfToolchain(): Promise<{ jsPDF: typeof import('jspdf').jsPDF }> {
  if (!pdfToolchain) {
    pdfToolchain = Promise.all([import('jspdf'), import('svg2pdf.js')]).then(([jsPdfMod]) => ({
      jsPDF: jsPdfMod.jsPDF,
    }));
  }
  return pdfToolchain;
}

export type FigureFormat = 'svg' | 'png' | 'pdf';

export interface ExportedFigure {
  readonly blob: Blob;
  readonly extension: string;
  readonly mimeType: string;
}

export interface ExportOptions {
  /** Target DPI for the PNG raster path. Default 300. */
  readonly dpi?: number;
  /**
   * When true, the SVG we serialise is first cloned into an isolated
   * `<svg>` element with inline width/height + xmlns + white
   * background. Default `true`. Switch off only if the caller has
   * already sanitised the element.
   */
  readonly normalise?: boolean;
}

const DEFAULT_DPI = 300;
const CSS_DPI = 96;

/**
 * Exports a live `SVGSVGElement` in the requested format. Returns a
 * `Blob` plus the preferred file extension + mime type for the
 * download.
 */
export async function exportFigure(
  svg: SVGSVGElement,
  format: FigureFormat,
  options: ExportOptions = {},
): Promise<ExportedFigure> {
  const cloned = options.normalise === false ? svg : normaliseSvg(svg);
  switch (format) {
    case 'svg':
      return exportSvgBlob(cloned);
    case 'png':
      return exportPng(cloned, options.dpi ?? DEFAULT_DPI);
    case 'pdf':
      return exportPdf(cloned);
  }
}

function exportSvgBlob(svg: SVGSVGElement): ExportedFigure {
  const serialised = new XMLSerializer().serializeToString(svg);
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n${serialised}`;
  return {
    blob: new Blob([body], { type: 'image/svg+xml;charset=utf-8' }),
    extension: 'svg',
    mimeType: 'image/svg+xml',
  };
}

async function exportPng(svg: SVGSVGElement, dpi: number): Promise<ExportedFigure> {
  const { widthPx, heightPx } = readSvgSize(svg);
  const scale = dpi / CSS_DPI;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(widthPx * scale));
  canvas.height = Math.max(1, Math.round(heightPx * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('exportFigure(png): 2d canvas context not available');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);

  const svgUrl = URL.createObjectURL(exportSvgBlob(svg).blob);
  try {
    const img = await loadImage(svgUrl);
    ctx.drawImage(img, 0, 0, widthPx, heightPx);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  const rawBlob = await canvasToPng(canvas);
  const withPhys = await injectPhysChunk(rawBlob, dpi);
  return {
    blob: withPhys,
    extension: 'png',
    mimeType: 'image/png',
  };
}

async function exportPdf(svg: SVGSVGElement): Promise<ExportedFigure> {
  const { jsPDF } = await loadPdfToolchain();
  const { widthPx, heightPx } = readSvgSize(svg);
  // 1 CSS px = 1/96 inch = 25.4/96 mm ≈ 0.2646 mm.
  const pxToMm = 25.4 / CSS_DPI;
  const widthMm = widthPx * pxToMm;
  const heightMm = heightPx * pxToMm;
  const doc = new jsPDF({
    orientation: widthMm >= heightMm ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
    compress: true,
  });
  await doc.svg(svg, { x: 0, y: 0, width: widthMm, height: heightMm });
  return {
    blob: doc.output('blob'),
    extension: 'pdf',
    mimeType: 'application/pdf',
  };
}

function normaliseSvg(svg: SVGSVGElement): SVGSVGElement {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  const { widthPx, heightPx } = readSvgSize(svg);
  clone.setAttribute('width', String(widthPx));
  clone.setAttribute('height', String(heightPx));
  if (!clone.getAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${widthPx} ${heightPx}`);
  }
  // Give the canvas rasteriser a concrete background — transparent
  // PNGs look odd in print preview.
  const style = clone.ownerDocument.createElement('style');
  style.textContent = '.recharts-surface { background: #ffffff; } svg { background: #ffffff; }';
  clone.insertBefore(style, clone.firstChild);
  return clone;
}

function readSvgSize(svg: SVGSVGElement): { widthPx: number; heightPx: number } {
  const rect = svg.getBoundingClientRect();
  const widthPx = rect.width > 0 ? rect.width : Number(svg.getAttribute('width')) || 640;
  const heightPx = rect.height > 0 ? rect.height : Number(svg.getAttribute('height')) || 360;
  return { widthPx, heightPx };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err instanceof ErrorEvent ? err.error : new Error('image load'));
    img.src = src;
  });
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('canvas.toBlob returned null'));
    }, 'image/png');
  });
}

/**
 * Insert a `pHYs` chunk immediately after the IHDR chunk so the PNG
 * carries authoritative 300 DPI metadata. Without this, consumers like
 * LaTeX's `\includegraphics` would scale the raster at the default
 * 72/96 DPI and blur publication-quality figures.
 */
async function injectPhysChunk(png: Blob, dpi: number): Promise<Blob> {
  const bytes = new Uint8Array(await png.arrayBuffer());
  // Signature is 8 bytes; IHDR starts at offset 8 with length (4) + type (4) +
  // data (13) + crc (4) = 25 bytes. pHYs is inserted immediately after IHDR.
  const ihdrStart = 8;
  const ihdrLength = readU32BE(bytes, ihdrStart);
  const ihdrEnd = ihdrStart + 4 + 4 + ihdrLength + 4;

  const ppm = Math.round(dpi * (1000 / 25.4));
  const physData = new Uint8Array(9);
  writeU32BE(physData, 0, ppm);
  writeU32BE(physData, 4, ppm);
  physData[8] = 1; // unit = meters

  const typeAndData = new Uint8Array(4 + physData.length);
  typeAndData.set(new TextEncoder().encode('pHYs'), 0);
  typeAndData.set(physData, 4);
  const crc = crc32(typeAndData);

  const chunk = new Uint8Array(4 + typeAndData.length + 4);
  writeU32BE(chunk, 0, physData.length);
  chunk.set(typeAndData, 4);
  writeU32BE(chunk, 4 + typeAndData.length, crc);

  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, ihdrEnd), 0);
  out.set(chunk, ihdrEnd);
  out.set(bytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return new Blob([out], { type: 'image/png' });
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function writeU32BE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}
