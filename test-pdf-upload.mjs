#!/usr/bin/env node
/**
 * Test PDF upload functionality
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log('🧪 Testing PDF parsing...\n');

try {
  // Test if pdf-parse works with canvas
  const pdfParse = require('pdf-parse');
  
  // Create a simple PDF buffer for testing (minimal valid PDF)
  const testPDF = Buffer.from(`%PDF-1.4
1 0 obj
<<
/Type /Catalog
/Pages 2 0 R
>>
endobj
2 0 obj
<<
/Type /Pages
/Kids [3 0 R]
/Count 1
>>
endobj
3 0 obj
<<
/Type /Page
/Parent 2 0 R
/Resources <<
/Font <<
/F1 <<
/Type /Font
/Subtype /Type1
/BaseFont /Helvetica
>>
>>
>>
/MediaBox [0 0 612 792]
/Contents 4 0 R
>>
endobj
4 0 obj
<<
/Length 44
>>
stream
BT
/F1 12 Tf
100 700 Td
(Test PDF) Tj
ET
endstream
endobj
xref
0 5
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000317 00000 n 
trailer
<<
/Size 5
/Root 1 0 R
>>
startxref
410
%%EOF`);

  console.log('  ✓ pdf-parse module loaded');
  
  pdfParse(testPDF).then(data => {
    console.log('  ✓ PDF parsing successful');
    console.log('  ✓ Extracted text:', data.text ? 'Yes' : 'No');
    console.log('\n✅ PDF upload should work!\n');
    process.exit(0);
  }).catch(err => {
    console.error('  ✗ PDF parsing failed:', err.message);
    console.log('\n⚠️  PDF parsing has issues. Will switch to alternative library.\n');
    process.exit(1);
  });
  
} catch (error) {
  console.error('  ✗ Error:', error.message);
  console.log('\n⚠️  Will switch to alternative PDF library.\n');
  process.exit(1);
}
