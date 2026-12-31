// DOCUMENTS: get the text out of files so they can be searched, summarised and asked about.
// The text is kept on this device only, next to the file.
const TEXT = {};
const textKey = id => 'text:' + id;
async function loadTexts() {
  for (const n of items('note')) if (n.fileName) { const t = await getFile(textKey(n.id)).catch(() => null); if (t) TEXT[n.id] = t; }
}
async function dropText(id) { delete TEXT[id]; await dropFile(textKey(id)).catch(() => {}); }

// A .pptx is a zip of XML files. This reads the slide text using only the browser.
async function slideText(blob) {
  const buf = await blob.arrayBuffer(), v = new DataView(buf), dec = new TextDecoder();
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This PowerPoint file looks damaged.');
  const slides = [];
  for (let i = 0, p = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    const match = dec.decode(new Uint8Array(buf, p + 46, nameLen)).match(/^ppt\/slides\/slide(\d+)\.xml$/);
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!match) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    let data = new Blob([new Uint8Array(buf, start, size)]);
    if (method === 8) data = await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    const xml = new DOMParser().parseFromString(await data.text(), 'application/xml');
    slides.push([+match[1], [...xml.getElementsByTagName('a:t')].map(t => t.textContent).join(' ')]);
  }
  return slides.sort((a, b) => a[0] - b[0]).map(([n, t]) => `Slide ${n}: ${t}`).join('\n');
}

async function readDoc(id, quiet) {
  try {
    const note = S.items[id], file = await getFile(id);
    if (!file) throw new Error('This file is on another device.');
    const ext = (note.fileName.split('.').pop() || '').toLowerCase();
    let text;
    if (['txt', 'md', 'csv'].includes(ext)) text = await file.text();
    else if (ext === 'pptx') text = await slideText(file);
    else if (['pdf', 'docx', 'xlsx', 'xls', 'odt', 'ods', 'html', 'htm'].includes(ext)) {
      if (file.size > 5e6) throw new Error('Files over 5 MB cannot be read.');
      text = (await backend('/read?name=' + encodeURIComponent(note.fileName), file)).text;
    } else throw new Error('This file type cannot be read. It is still stored.');
    if (!text.trim()) throw new Error('No text found. It may be a scanned or picture-only file.');
    await putFile(textKey(id), TEXT[id] = text.slice(0, 200000));
    if (!busy()) render();
  } catch (e) { if (!quiet) alert(e.message); }
}

const docButtons = n => !n.fileName ? (n.text ? btn('Summarise', 'summarise', `data-id="${esc(n.id)}"`, 'link') : '')
  : btn('Download', 'file', `data-id="${esc(n.id)}"`, 'link')
    + (TEXT[n.id] ? btn('Summarise', 'summarise', `data-id="${esc(n.id)}"`, 'link') : btn('Read text', 'readDoc', `data-id="${esc(n.id)}"`, 'link'));
ACT.readDoc = el => readDoc(el.dataset.id);
ACT.summarise = async el => {
  const n = S.items[el.dataset.id], text = TEXT[el.dataset.id] || n.text || '';
  if (!aiReady()) return alert('Sign in and add your backend (Settings) to use summaries.');
  dialog(`<h3>${esc(n.title)}</h3><p id="summary">Summarising…</p>`);
  let out;
  try { out = (await backend('/ask', { question: 'Summarise this document in up to 8 short points a student should remember.', records: 'DOCUMENT:\n' + text.slice(0, 11500) })).answer; }
  catch (e) { out = e.message; }
  const box = $('#summary');
  if (box) { box.style.whiteSpace = 'pre-line'; box.textContent = out + (text.length > 11500 ? '\n\n(Only the first part of this document was summarised.)' : ''); }
};

// The few passages that share the most words with the question
function excerpts(question) {
  const words = [...new Set(question.toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter(w => !['the', 'and', 'what', 'how', 'are', 'for', 'about', 'from', 'this', 'that', 'with', 'does', 'have'].includes(w));
  const found = [];
  for (const n of items('note')) {
    const text = TEXT[n.id] || '';
    for (let i = 0; i < text.length; i += 900) {
      const part = text.slice(i, i + 1000), low = (n.title + ' ' + part).toLowerCase();
      const score = words.filter(w => low.includes(w)).length;
      if (score) found.push({ score, line: `From "${n.title}": ${part.replace(/\s+/g, ' ')}` });
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 3).map(f => f.line);
}
