// Structure-aware chunking for MEMORA ingestion.
//
// Documents are split on natural boundaries first (markdown-style headings when the
// source has them, PDF page boundaries otherwise), then into overlapping windows that
// break at sentence edges. Each chunk carries metadata (section heading, page range,
// character range) so answers can cite back to the exact source location.

export interface PageSlice {
  page: number;
  text: string;
}

export interface ChunkMeta {
  heading?: string;
  page?: number;
  pageEnd?: number;
  charStart: number;
  charEnd: number;
}

export interface DocumentStructure {
  text: string;
  /** Present for PDFs — used to attach page numbers and to segment on page breaks. */
  pages?: PageSlice[];
}

export interface ChunkOut {
  content: string;
  chunkIndex: number;
  metadata: ChunkMeta;
}

export const MIN_CHUNK_SIZE = 400;
export const MAX_CHUNK_SIZE = 4000;
export const MAX_CHUNKS_PER_DOC = 800;

/** Collapse whitespace noise while keeping line/paragraph structure. */
export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Remove standalone page-number artefacts from extracted PDF text (e.g. "12", "Page 3"). */
export function stripPageNumbers(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*(?:page\s*)?\d{1,4}\s*(?:\/\s*\d{1,4})?$/i.test(line))
    .join("\n");
}

interface Segment {
  text: string;
  heading?: string;
  page?: number;
}

/** Split a heading-marked text (markdown-style "# / ## title" lines) into sections. */
function splitOnHeadings(text: string): Segment[] {
  const lines = text.split("\n");
  const segments: Segment[] = [];
  let current: string[] = [];
  let currentHeading: string | undefined;
  let docTitle: string | undefined;

  const h1Pattern = /^#\s+(.+?)\s*$/;
  const headingPattern = /^#{2,4}\s+(.+?)\s*$/;

  for (const line of lines) {
    const h1 = line.match(h1Pattern);
    if (h1 && !docTitle && current.length === 0 && segments.length === 0) {
      docTitle = h1[1].trim();
      continue;
    }

    const match = line.match(headingPattern);
    if (match) {
      if (current.some((l) => l.trim())) {
        const body = current.join("\n").trim();
        segments.push({
          text: currentHeading ? `${currentHeading}\n${body}` : docTitle ? `${docTitle}\n${body}` : body,
          heading: currentHeading ?? docTitle,
        });
      }
      current = [];
      currentHeading = match[1].trim();
      continue;
    }
    current.push(line);
  }
  if (current.some((l) => l.trim())) {
    const body = current.join("\n").trim();
    segments.push({
      text: currentHeading ? `${currentHeading}\n${body}` : docTitle ? `${docTitle}\n${body}` : body,
      heading: currentHeading ?? docTitle,
    });
  }

  return segments.length > 0
    ? segments
    : [{ text: text.trim(), heading: docTitle }];
}

/** Page-aware segments: normalized page texts joined with blank lines. */
function segmentsFromPages(pages: PageSlice[]): { segments: Segment[]; pageOffsets: number[]; text: string } {
  const segments: Segment[] = [];
  const pageOffsets: number[] = [];
  let text = "";
  for (const p of pages) {
    pageOffsets.push(text.length);
    segments.push({ text: p.text, page: p.page });
    text += p.text + "\n\n";
  }
  return { segments, pageOffsets, text: text.trimEnd() };
}

function pageAtOffset(offsets: number[], pos: number): number {
  // offsets[i] is the char offset where page i+1 starts
  let page = 1;
  for (let i = 0; i < offsets.length; i++) {
    if (pos >= offsets[i]) page = i + 1;
    else break;
  }
  return page;
}

/** Find a sentence/word boundary near the end of the window to avoid mid-sentence cuts. */
function findBoundary(text: string, start: number, end: number): number {
  const window = text.slice(start, end);
  const minAcceptable = Math.floor(window.length * 0.6);
  let best = -1;

  for (const mark of [". ", "? ", "! ", ".\n", ";\n", "\n"]) {
    const idx = window.lastIndexOf(mark);
    if (idx > best) best = idx;
  }
  if (best >= minAcceptable) return start + best + 1;

  const space = window.lastIndexOf(" ");
  if (space >= minAcceptable) return start + space + 1;

  return end; // hard cut
}

export function chunkDocument(
  structure: DocumentStructure,
  chunkSize = 1000,
  overlap = 150,
): ChunkOut[] {
  const size = Math.min(Math.max(chunkSize, MIN_CHUNK_SIZE), MAX_CHUNK_SIZE);
  const ovl = Math.min(Math.max(Math.floor(overlap), 0), Math.floor(size / 2));

  // Build the canonical text + segments
  let text: string;
  let segments: Segment[];
  let pageOffsets: number[] | null = null;

  if (structure.pages && structure.pages.length > 0) {
    const built = segmentsFromPages(structure.pages.map((p) => ({ ...p, text: normalizeText(p.text) })));
    text = built.text;
    segments = built.segments;
    pageOffsets = built.pageOffsets;
  } else {
    text = normalizeText(structure.text);
    segments = splitOnHeadings(text);
  }

  const chunks: ChunkOut[] = [];
  let offsetBase = 0; // char offset of the current segment start within `text`
  let chunkIndex = 0;

  for (const segment of segments) {
    const segStartInText = pageOffsets
      ? pageOffsets[(segment.page ?? 1) - 1]
      : text.indexOf(segment.text.slice(0, 80), offsetBase);
    const base = segStartInText >= 0 ? segStartInText : offsetBase;
    offsetBase = base + segment.text.length;

    const seg = segment.text;
    if (!seg.trim()) continue;

    let start = 0;
    while (start < seg.length) {
      let end = Math.min(start + size, seg.length);
      if (end < seg.length) {
        end = findBoundary(seg, start, end);
      }

      const content = seg.slice(start, end).trim();
      // absorb tiny trailing fragments into the previous chunk
      if (content.length < 25 && chunks.length > 0) {
        const prev = chunks[chunks.length - 1];
        prev.content = `${prev.content} ${content}`.trim();
        prev.metadata.charEnd = prev.metadata.charEnd + content.length + 1;
        start = end;
        continue;
      }
      if (!content) {
        start = end;
        continue;
      }

      const charStart = base + start;
      const charEnd = base + end;
      const page = segment.page ?? (pageOffsets ? pageAtOffset(pageOffsets, charStart) : undefined);
      const pageEnd = segment.page ?? (pageOffsets ? pageAtOffset(pageOffsets, Math.max(charEnd - 1, charStart)) : undefined);

      chunks.push({
        content,
        chunkIndex: chunkIndex++,
        metadata: {
          heading: segment.heading,
          page,
          pageEnd: pageEnd && pageEnd !== page ? pageEnd : undefined,
          charStart,
          charEnd,
        },
      });

      if (end >= seg.length) break;
      start = Math.max(end - ovl, start + 1); // guarantee forward progress
    }

    if (chunks.length >= MAX_CHUNKS_PER_DOC) break;
  }

  return chunks.slice(0, MAX_CHUNKS_PER_DOC);
}
