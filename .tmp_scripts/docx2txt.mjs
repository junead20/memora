import fs from 'node:fs';
const src = process.argv[2];
const out = process.argv[3];
let xml = fs.readFileSync(src, 'utf8');
const body = xml.split('<w:body>')[1] ?? xml;
// tables -> mark cells, rows
const blocks = body.split(/<\/w:p>/).map(p => {
  let t = p.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<\/w:tr>/g, '\n');
  // keep only w:t contents
  const parts = [...t.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m => m[1]);
  return parts.join('');
}).map(s => s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&'));
fs.writeFileSync(out, blocks.join('\n'), 'utf8');
console.log('paragraphs:', blocks.length, 'chars:', blocks.join('\n').length);
