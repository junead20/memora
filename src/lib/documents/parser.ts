// Text extraction behind a common interface: PDF → pdf-parse (page-aware),
// DOCX → mammoth (heading-preserving), plain text formats → utf8.
export interface ParsedDocument {
  /** Canonical full text (normalized). */
  text: string;
  /** Per-page slices for PDFs; enables page-level citations. */
  pages?: { page: number; text: string }[];
  pageCount?: number;
  provider: string;
}

import mammoth from "mammoth";
import { normalizeText, stripPageNumbers } from "../ai/chunking";
import { PDFExtract } from 'pdf.js-extract';

export const SUPPORTED_EXTENSIONS = ["pdf", "docx", "txt", "md", "csv", "json"] as const;

export function getFileExtension(filename: string): string {
  return filename.split(".").pop()?.toLowerCase() ?? "";
}

export function isSupportedFile(filename: string): boolean {
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(getFileExtension(filename));
}

export async function parseDocument(buffer: Buffer, filename: string): Promise<ParsedDocument> {
  const extension = getFileExtension(filename);

  switch (extension) {
    case "pdf":
      return parsePDF(buffer);
    case "docx":
      return parseDOCX(buffer);
    case "txt":
    case "md":
    case "csv":
    case "json":
      return parseText(buffer);
    default:
      throw new Error(
        `Unsupported file format: .${extension}. Supported formats: PDF, DOCX, TXT, MD, CSV, JSON.`,
      );
  }
}

async function parsePDF(buffer: Buffer): Promise<ParsedDocument> {
  try {
    const pdfExtract = new PDFExtract();
    const data = await pdfExtract.extractBuffer(buffer);
    
    if (!data.pages || data.pages.length === 0) {
      throw new Error(
        "No extractable text found in this PDF (it may be a scanned image — OCR is required).",
      );
    }

    // Extract text from all pages, preserving line breaks via Y coordinates
    const pages = data.pages.map((page, index) => {
      let lastY: number | null = null;
      let pageText = "";
      for (const item of page.content as { str: string; y?: number }[]) {
        const str = item.str ?? "";
        if (!str.trim()) continue;
        if (lastY !== null && typeof item.y === "number" && Math.abs(item.y - lastY) > 4) {
          pageText += "\n";
        } else if (pageText.length > 0 && !pageText.endsWith("\n") && !pageText.endsWith(" ")) {
          pageText += " ";
        }
        pageText += str;
        if (typeof item.y === "number") lastY = item.y;
      }
      return {
        page: index + 1,
        text: stripPageNumbers(normalizeText(pageText.trim())),
      };
    }).filter((p) => p.text.length > 0);

    if (pages.length === 0 || pages.every(p => p.text.length < 40)) {
      throw new Error(
        "No extractable text found in this PDF (it may be a scanned image — OCR is required).",
      );
    }

    const text = pages.map(p => p.text).join("\n\n");
    
    return { 
      text: normalizeText(text), 
      pages,
      pageCount: data.pages.length, 
      provider: "pdf.js-extract" 
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes("No extractable text")) {
      throw error;
    }
    throw new Error(`Failed to parse PDF: ${error instanceof Error ? error.message : error}`);
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

async function parseDOCX(buffer: Buffer): Promise<ParsedDocument> {
  try {
    // convertToHtml preserves heading structure (h1-h6) which we re-emit as
    // markdown-style "##" markers so the chunker can split on sections.
    const { value: html } = await mammoth.convertToHtml({ buffer });
    const blocks = [...html.matchAll(/<(h[1-6]|p|li|tr)[^>]*>([\s\S]*?)<\/\1>/gi)];

    let text = "";
    for (const block of blocks) {
      const tag = block[1].toLowerCase();
      // For table rows, separate cells with " | " so key-value tables stay readable
      const rawInner = tag === "tr" ? block[2].replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, " | ") : block[2];
      const inner = decodeHtmlEntities(rawInner.replace(/<[^>]+>/g, "")).trim();
      if (!inner) continue;
      if (tag.startsWith("h")) {
        text += `\n\n## ${inner}\n\n`;
      } else {
        text += `${inner}\n\n`;
      }
    }

    if (!text.trim()) {
      // fallback: raw text extraction without structure
      const raw = await mammoth.extractRawText({ buffer });
      text = raw.value ?? "";
    }

    const normalized = normalizeText(text);
    if (!normalized) throw new Error("The Word document contains no readable text.");
    return { text: normalized, provider: "mammoth" };
  } catch (error: unknown) {
    if (error instanceof Error && error.message.includes("no readable text")) throw error;
    throw new Error(`Failed to parse Word document: ${error instanceof Error ? error.message : error}`);
  }
}

async function parseText(buffer: Buffer): Promise<ParsedDocument> {
  const text = buffer.toString("utf8").replace(/^\uFEFF/, ""); // strip BOM
  if (!text.trim()) throw new Error("The uploaded file contains no readable text.");
  return { text, provider: "plaintext" };
}
