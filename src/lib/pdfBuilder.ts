export interface PdfImageInput {
  bytes: Uint8Array;
  mimeType?: string;
}

export interface BuildPdfOptions {
  title?: string;
  creator?: string;
}

export interface BuiltPdf {
  blob: Blob;
  pageCount: number;
  includedIndexes: number[];
}

interface JpegHeaderInfo {
  width: number;
  height: number;
  components: number;
  exifOrientation: number;
}

interface PreparedPdfPage {
  jpegBytes: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  colorSpace: 'DeviceRGB' | 'DeviceGray';
}

const MAX_CANVAS_SIDE = 4096;
const TARGET_MAX_PAGE_PT = 792; // 11 inches at 72 pt/in
const MIN_PAGE_PT = 72;
const PDF_MAX_PAGE_PT = 14400; // PDF 1.4 coordinate ceiling

const textEncoder = new TextEncoder();

function toArrayBufferUint8(source: Uint8Array): Uint8Array<ArrayBuffer> {
  if (source.buffer instanceof ArrayBuffer && source.byteOffset === 0 && source.byteLength === source.buffer.byteLength) {
    return source as Uint8Array<ArrayBuffer>;
  }
  const copy = new Uint8Array(new ArrayBuffer(source.byteLength));
  copy.set(source);
  return copy;
}

function isJpegBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function detectMimeType(bytes: Uint8Array, fallbackMime?: string): string {
  if (isJpegBytes(bytes)) return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'image/gif';
  }
  if (fallbackMime && fallbackMime.startsWith('image/')) {
    return fallbackMime.split(';')[0].trim().toLowerCase();
  }
  return 'application/octet-stream';
}

function readU16(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (littleEndian) {
    return bytes[offset] | (bytes[offset + 1] << 8);
  }
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (littleEndian) {
    return (
      (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
      0
    );
  }
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readExifOrientation(bytes: Uint8Array, segmentStart: number, segmentEnd: number): number {
  // Expect "Exif\0\0" header followed by TIFF header
  if (segmentStart + 14 > segmentEnd) return 1;
  if (
    bytes[segmentStart] !== 0x45 || // E
    bytes[segmentStart + 1] !== 0x78 || // x
    bytes[segmentStart + 2] !== 0x69 || // i
    bytes[segmentStart + 3] !== 0x66 || // f
    bytes[segmentStart + 4] !== 0x00 ||
    bytes[segmentStart + 5] !== 0x00
  ) {
    return 1;
  }

  const tiffStart = segmentStart + 6;
  const b0 = bytes[tiffStart];
  const b1 = bytes[tiffStart + 1];
  const littleEndian = b0 === 0x49 && b1 === 0x49;
  const bigEndian = b0 === 0x4d && b1 === 0x4d;
  if (!littleEndian && !bigEndian) return 1;

  if (readU16(bytes, tiffStart + 2, littleEndian) !== 0x002a) return 1;
  const ifdOffset = readU32(bytes, tiffStart + 4, littleEndian);
  const ifdPos = tiffStart + ifdOffset;
  if (ifdPos + 2 > segmentEnd) return 1;

  const entryCount = readU16(bytes, ifdPos, littleEndian);
  for (let i = 0; i < entryCount; i++) {
    const entryPos = ifdPos + 2 + i * 12;
    if (entryPos + 12 > segmentEnd) break;
    const tag = readU16(bytes, entryPos, littleEndian);
    if (tag === 0x0112) {
      const value = readU16(bytes, entryPos + 8, littleEndian);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

function parseJpegHeader(bytes: Uint8Array): JpegHeaderInfo | null {
  if (!isJpegBytes(bytes)) return null;

  let offset = 2;
  let exifOrientation = 1;
  const len = bytes.length;

  while (offset < len) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < len && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= len) break;

    const marker = bytes[offset];
    offset += 1;

    // Standalone markers with no payload length
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    // End of image or start of compressed scan data
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    if (offset + 2 > len) break;

    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > len) break;

    const dataStart = offset + 2;
    const dataEnd = offset + segmentLength;

    if (marker === 0xe1 && exifOrientation === 1) {
      exifOrientation = readExifOrientation(bytes, dataStart, dataEnd);
    }

    // SOF0 (baseline), SOF1 (extended sequential), SOF2 (progressive)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (dataStart + 6 <= dataEnd) {
        const height = (bytes[dataStart + 1] << 8) | bytes[dataStart + 2];
        const width = (bytes[dataStart + 3] << 8) | bytes[dataStart + 4];
        const components = bytes[dataStart + 5];
        if (width > 0 && height > 0) {
          return { width, height, components, exifOrientation };
        }
      }
      return null;
    }

    offset = dataEnd;
  }

  return null;
}

async function decodeToCanvasJpeg(
  bytes: Uint8Array<ArrayBuffer>,
  mimeType: string
): Promise<PreparedPdfPage> {
  const sourceBlob = new Blob([bytes], { type: mimeType });

  let drawSource: CanvasImageSource;
  let naturalWidth: number;
  let naturalHeight: number;
  let cleanup: () => void = () => {};

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(sourceBlob, {
        imageOrientation: 'from-image',
      });
      drawSource = bitmap;
      naturalWidth = bitmap.width;
      naturalHeight = bitmap.height;
      cleanup = () => bitmap.close();
    } catch {
      const img = await loadHtmlImage(sourceBlob);
      drawSource = img.element;
      naturalWidth = img.element.naturalWidth;
      naturalHeight = img.element.naturalHeight;
      cleanup = img.cleanup;
    }
  } else {
    const img = await loadHtmlImage(sourceBlob);
    drawSource = img.element;
    naturalWidth = img.element.naturalWidth;
    naturalHeight = img.element.naturalHeight;
    cleanup = img.cleanup;
  }

  try {
    if (naturalWidth <= 0 || naturalHeight <= 0) {
      throw new Error('Decoded image has invalid dimensions.');
    }

    let targetWidth = naturalWidth;
    let targetHeight = naturalHeight;
    const maxSide = Math.max(targetWidth, targetHeight);
    if (maxSide > MAX_CANVAS_SIDE) {
      const scale = MAX_CANVAS_SIDE / maxSide;
      targetWidth = Math.max(1, Math.round(targetWidth * scale));
      targetHeight = Math.max(1, Math.round(targetHeight * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    // Fill white background so transparent PNG/WebP/GIF images render cleanly in PDF viewers
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size > 0) {
            resolve(blob);
          } else {
            reject(new Error('Failed to encode image page as JPEG.'));
          }
        },
        'image/jpeg',
        0.92
      );
    });

    const jpegBuffer = await jpegBlob.arrayBuffer();
    return {
      jpegBytes: new Uint8Array(jpegBuffer),
      width: targetWidth,
      height: targetHeight,
      colorSpace: 'DeviceRGB',
    };
  } finally {
    cleanup();
  }
}

function loadHtmlImage(
  blob: Blob
): Promise<{ element: HTMLImageElement; cleanup: () => void }> {
  const objectUrl = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      resolve({
        element: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to decode image for PDF export.'));
    };
    img.src = objectUrl;
  });
}

async function prepareImagePage(input: PdfImageInput): Promise<PreparedPdfPage> {
  const safeBytes = toArrayBufferUint8(input.bytes);
  const detectedMime = detectMimeType(safeBytes, input.mimeType);

  if (detectedMime === 'image/jpeg') {
    const header = parseJpegHeader(safeBytes);
    // Embed raw JPEG bytes losslessly when upright and RGB/Grayscale
    if (
      header &&
      header.exifOrientation === 1 &&
      (header.components === 1 || header.components === 3)
    ) {
      return {
        jpegBytes: safeBytes,
        width: header.width,
        height: header.height,
        colorSpace: header.components === 1 ? 'DeviceGray' : 'DeviceRGB',
      };
    }
  }

  return decodeToCanvasJpeg(safeBytes, detectedMime === 'application/octet-stream' ? 'image/png' : detectedMime);
}

function computePagePoints(pxWidth: number, pxHeight: number): { widthPt: number; heightPt: number } {
  const safeW = Math.max(1, pxWidth);
  const safeH = Math.max(1, pxHeight);
  const longest = Math.max(safeW, safeH);
  const scale = TARGET_MAX_PAGE_PT / longest;

  let widthPt = safeW * scale;
  let heightPt = safeH * scale;

  const minSide = Math.min(widthPt, heightPt);
  if (minSide < MIN_PAGE_PT) {
    const boost = MIN_PAGE_PT / minSide;
    widthPt *= boost;
    heightPt *= boost;
  }

  const maxSide = Math.max(widthPt, heightPt);
  if (maxSide > PDF_MAX_PAGE_PT) {
    const clamp = PDF_MAX_PAGE_PT / maxSide;
    widthPt *= clamp;
    heightPt *= clamp;
  }

  return {
    widthPt: Number(widthPt.toFixed(2)),
    heightPt: Number(heightPt.toFixed(2)),
  };
}

function formatPdfTextString(value: string): string {
  const trimmed = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  const isPrintableAscii = /^[\x20-\x7E]*$/.test(trimmed);
  if (isPrintableAscii) {
    const escaped = trimmed
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
    return `(${escaped})`;
  }

  // Encode Unicode titles as UTF-16BE hex string with BOM per PDF 1.4 spec
  let hex = 'FEFF';
  for (let i = 0; i < trimmed.length; i++) {
    hex += trimmed.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return `<${hex}>`;
}

function formatPdfDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(
    date.getUTCHours()
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

export async function buildImagesPdf(
  images: PdfImageInput[],
  options: BuildPdfOptions = {}
): Promise<BuiltPdf> {
  if (images.length === 0) {
    throw new Error('No images were provided for PDF generation.');
  }

  const pages: PreparedPdfPage[] = [];
  const includedIndexes: number[] = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    if (!img.bytes || img.bytes.byteLength === 0) continue;
    try {
      const page = await prepareImagePage(img);
      pages.push(page);
      includedIndexes.push(i);
    } catch {
      // Skip individual corrupted/unsupported images so remaining slides still export
    }
  }

  if (pages.length === 0) {
    throw new Error('None of the images could be converted into PDF pages.');
  }

  // PDF Object layout:
  // 1 = Catalog
  // 2 = Pages root
  // For each page index i (0..N-1):
  //   imageObjId   = 3 + i * 3
  //   contentObjId = 4 + i * 3
  //   pageObjId    = 5 + i * 3
  // infoObjId = 3 + N * 3
  const pageObjIds = pages.map((_, i) => 5 + i * 3);
  const infoObjId = 3 + pages.length * 3;
  const totalObjects = infoObjId;

  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const offsets = new Array<number>(totalObjects + 1).fill(0);
  let byteLength = 0;

  const pushBytes = (data: Uint8Array<ArrayBuffer>) => {
    chunks.push(data);
    byteLength += data.byteLength;
  };

  const pushAscii = (str: string) => {
    pushBytes(toArrayBufferUint8(textEncoder.encode(str)));
  };

  const beginObject = (id: number) => {
    offsets[id] = byteLength;
    pushAscii(`${id} 0 obj\n`);
  };

  const endObject = () => {
    pushAscii('\nendobj\n');
  };

  // PDF 1.4 header + binary marker comment ("%????\n")
  pushAscii('%PDF-1.4\n');
  pushBytes(toArrayBufferUint8(new Uint8Array([0x25, 0xff, 0xff, 0xff, 0xff, 0x0a])));

  // 1: Catalog
  beginObject(1);
  pushAscii('<< /Type /Catalog /Pages 2 0 R >>');
  endObject();

  // 2: Pages root
  beginObject(2);
  const kids = pageObjIds.map((id) => `${id} 0 R`).join(' ');
  pushAscii(`<< /Type /Pages /Kids [ ${kids} ] /Count ${pages.length} >>`);
  endObject();

  // Page triples
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const imageObjId = 3 + i * 3;
    const contentObjId = 4 + i * 3;
    const pageObjId = 5 + i * 3;
    const { widthPt, heightPt } = computePagePoints(page.width, page.height);

    // Image XObject
    beginObject(imageObjId);
    pushAscii(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /${page.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode ` +
        `/Length ${page.jpegBytes.byteLength} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushAscii('\nendstream');
    endObject();

    // Content stream drawing the image full-bleed onto the aspect-matched page
    const drawCommand = `q\n${widthPt} 0 0 ${heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const drawBytes = toArrayBufferUint8(textEncoder.encode(drawCommand));
    beginObject(contentObjId);
    pushAscii(`<< /Length ${drawBytes.byteLength} >>\nstream\n`);
    pushBytes(drawBytes);
    pushAscii('endstream');
    endObject();

    // Page object
    beginObject(pageObjId);
    pushAscii(
      `<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${widthPt} ${heightPt} ] ` +
        `/Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>`
    );
    endObject();
  }

  // Document info dictionary
  const titleStr = formatPdfTextString(options.title || 'savii Image Collection');
  const creatorStr = formatPdfTextString(options.creator || 'savii');
  const dateStr = formatPdfDate(new Date());
  beginObject(infoObjId);
  pushAscii(
    `<< /Title ${titleStr} /Creator ${creatorStr} /Producer (savii PDF Builder) ` +
      `/CreationDate (${dateStr}) >>`
  );
  endObject();

  // Cross-reference table
  const xrefOffset = byteLength;
  pushAscii(`xref\n0 ${totalObjects + 1}\n`);
  pushAscii('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id++) {
    const offsetPadded = String(offsets[id]).padStart(10, '0');
    pushAscii(`${offsetPadded} 00000 n \n`);
  }

  // Trailer
  pushAscii(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R /Info ${infoObjId} 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`
  );

  return {
    blob: new Blob(chunks, { type: 'application/pdf' }),
    pageCount: pages.length,
    includedIndexes,
  };
}
