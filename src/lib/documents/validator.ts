// Automated pre-validation of document content before it enters organizational memory:
// length/quality heuristics plus PII & secret pattern detection. Results are stored on
// the document (autoValidationMeta) and surfaced in the admin approval queue.
import type { ValidationResult } from "../types";

export function validateDocumentContent(content: string, _filename: string): ValidationResult {
  const warnings: string[] = [];
  const trimmed = content.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  // 1. Length checks
  if (wordCount < 15) {
    warnings.push("Document content is extremely brief (under 15 words).");
  }

  // 2. Sensitive data & PII patterns
  let sensitiveDataDetected = false;

  const apiKeyRegex =
    /(sk-[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16}|ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{40,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)/i;
  if (apiKeyRegex.test(content)) {
    sensitiveDataDetected = true;
    warnings.push("Potential API key, secret, or private key detected in document.");
  }

  const creditCardRegex = /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13})\b/;
  if (creditCardRegex.test(content)) {
    sensitiveDataDetected = true;
    warnings.push("Potential credit card number pattern detected.");
  }

  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/;
  if (ssnRegex.test(content)) {
    sensitiveDataDetected = true;
    warnings.push("Potential Social Security Number (SSN) detected.");
  }

  const passwordRegex = /(?:password|passwd|secret_key|api_key)\s*[:=]\s*["']?[^\s"']{6,}["']?/i;
  if (passwordRegex.test(content)) {
    sensitiveDataDetected = true;
    warnings.push("Potential plaintext password/credential assignment detected.");
  }

  const emailCount = (content.match(/\b[\w.+-]+@[\w-]+\.[\w.]{2,}\b/g) ?? []).length;
  if (emailCount >= 5) {
    warnings.push(`Contains ${emailCount} email addresses — review for personal data before broad sharing.`);
  }

  // 3. Quality scoring
  let qualityScore = 100;

  if (wordCount < 30) qualityScore -= 30;
  else if (wordCount < 100) qualityScore -= 10;
  else if (wordCount > 50000) qualityScore -= 5; // unwieldy single doc

  if (sensitiveDataDetected) qualityScore -= 40;

  const sentences = trimmed.split(/[.!?]+\s/).filter((s) => s.length > 0);
  const avgSentenceLength = sentences.length > 0 ? wordCount / sentences.length : wordCount;
  if (avgSentenceLength > 45) {
    qualityScore -= 10;
    warnings.push("Very long average sentence length — consider splitting dense paragraphs.");
  }

  const symbolCount = (content.match(/[^a-zA-Z0-9\s.,;:!?'"()\[\]{}\-_/\\]/g) ?? []).length;
  const symbolRatio = symbolCount / Math.max(content.length, 1);
  if (symbolRatio > 0.25) {
    qualityScore -= 20;
    warnings.push("High density of special symbols/binary code detected.");
  }

  // Structure bonus: headings or numbered lists suggest a curated document
  if (/^#{1,4}\s+\S/m.test(content) || /^\s*\d+\.\s+\S/m.test(content)) {
    qualityScore += 5;
  }

  qualityScore = Math.max(0, Math.min(100, qualityScore));

  const readability: ValidationResult["readability"] =
    qualityScore < 50 ? "POOR" : qualityScore < 80 ? "MODERATE" : "HIGH";

  const autoApproved = qualityScore >= 75 && !sensitiveDataDetected;

  return {
    qualityScore,
    sensitiveDataDetected,
    warnings,
    autoApproved,
    wordCount,
    readability,
  };
}
