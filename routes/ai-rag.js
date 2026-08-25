const express  = require('express');
const multer   = require('multer');
const axios    = require('axios');
const pdfParse = require('pdf-parse');
const JSZip    = require('jszip');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

// ── In-memory stores ─────────────────────────────────────────────────────────
const ragSessions = new Map(); // sessionId → { graph, createdAt }
const buildQueues = new Map(); // buildId   → build state object
const SESSION_TTL = 45 * 60 * 1000; // 45 min

setInterval(() => {
  const now = Date.now();
  for (const [id, s] of ragSessions) if (now - s.createdAt > SESSION_TTL) ragSessions.delete(id);
}, 10 * 60 * 1000);

// ── Text utilities ────────────────────────────────────────────────────────────
function splitIntoChunks(text, maxLen = 950) {
  // Prefer paragraph boundaries; fall back to fixed slices
  const paras = text
    .split(/\n{2,}/)
    .map(p => p.replace(/\s+/g, ' ').trim())
    .filter(p => p.length > 40);

  const chunks = [];
  let cur = '';
  for (const p of paras) {
    if (cur && (cur + ' ' + p).length > maxLen) {
      chunks.push(cur.trim());
      cur = p;
    } else {
      cur = cur ? cur + ' ' + p : p;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());

  // Fallback for single-paragraph / badly formatted PDFs
  if (chunks.length <= 1 && text.length > maxLen) {
    chunks.length = 0;
    for (let i = 0; i < text.length; i += maxLen) {
      const slice = text.slice(i, i + maxLen).trim();
      if (slice.length > 40) chunks.push(slice);
    }
  }
  return chunks.filter(c => c.length > 30);
}

// ── Build a single graph node via Mistral (or fallback) ───────────────────────
async function buildNode(chunk, idx, apiKey) {
  if (apiKey) {
    try {
      const res = await axios.post('https://api.mistral.ai/v1/chat/completions', {
        model: 'mistral-small-latest',
        temperature: 0,
        messages: [{
          role: 'user',
          content:
            'Analyze this PDF text segment. Return ONLY valid JSON (no markdown fences) with these exact fields:\n' +
            '{"title":"concise 5-8 word title","summary":"2-3 sentence summary","description":"key facts, named entities, main topics"}\n\n' +
            'Text:\n' + chunk.substring(0, 1400),
        }],
      }, {
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        timeout: 16000,
      });
      const content = res.data?.choices?.[0]?.message?.content || '';
      const s = content.indexOf('{'), e = content.lastIndexOf('}');
      if (s !== -1 && e > s) {
        const j = JSON.parse(content.slice(s, e + 1));
        return {
          id:          `node-${String(idx + 1).padStart(3, '0')}`,
          title:       String(j.title       || `Section ${idx + 1}`).slice(0, 120).trim(),
          summary:     String(j.summary     || '').slice(0, 500).trim(),
          description: String(j.description || '').slice(0, 350).trim(),
          rawText:     chunk,
        };
      }
    } catch { /* fall through to basic node */ }
  }

  // Fallback — no AI key or API failure
  const sentences = chunk.match(/[^.!?]+[.!?]+/g) || [];
  return {
    id:          `node-${String(idx + 1).padStart(3, '0')}`,
    title:       `Section ${idx + 1}`,
    summary:     sentences.slice(0, 2).join(' ').trim() || chunk.substring(0, 150),
    description: '',
    rawText:     chunk,
  };
}

// ── Background build process ──────────────────────────────────────────────────
async function processBuild(buildId) {
  const build = buildQueues.get(buildId);
  if (!build) return;
  build.status = 'running';
  try {
    for (let i = 0; i < build.chunks.length; i++) {
      if (!buildQueues.has(buildId)) return; // client disconnected & cleaned up
      const node = await buildNode(build.chunks[i], i, build.apiKey);
      build.nodes.push(node);
    }
    const graph = {
      id:         buildId,
      fileName:   build.fileName,
      pageCount:  build.pageCount,
      totalChars: build.totalChars,
      nodes:      build.nodes,
      createdAt:  Date.now(),
    };
    ragSessions.set(buildId, { graph, pdfBuffer: build.pdfBuffer, createdAt: Date.now() });
    build.status = 'complete';
  } catch (err) {
    build.status  = 'error';
    build.error   = err.message;
  }
}

// ── POST /ai-rag-build ────────────────────────────────────────────────────────
router.post('/ai-rag-build', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No PDF file uploaded.' });

    const data    = await pdfParse(req.file.buffer);
    const rawText = (data.text || '').trim();
    if (!rawText) {
      return res.status(400).json({
        error: 'Could not extract text from this PDF. It may be a scanned/image-only document.',
      });
    }

    const chunks  = splitIntoChunks(rawText, 950).slice(0, 30); // cap at 30 nodes
    const buildId = uuidv4();
    const apiKey  = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;

    buildQueues.set(buildId, {
      status:       'pending',
      chunks,
      nodes:        [],
      emittedCount: 0,
      fileName:     req.file.originalname,
      pageCount:    data.numpages || 0,
      totalChars:   rawText.length,
      pdfBuffer:    req.file.buffer,
      apiKey,
      error:        null,
    });

    res.json({
      buildId,
      total:     chunks.length,
      fileName:  req.file.originalname,
      pageCount: data.numpages || 0,
    });

    processBuild(buildId); // non-blocking
  } catch (err) {
    console.error('RAG build error:', err);
    res.status(500).json({ error: 'PDF processing failed: ' + err.message });
  }
});

// ── GET /ai-rag-stream?buildId=xxx  (Server-Sent Events) ─────────────────────
router.get('/ai-rag-stream', (req, res) => {
  const buildId = (req.query.buildId || '').trim();
  if (!buildId) { res.status(400).end(); return; }

  res.setHeader('Content-Type',  'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection',    'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = obj => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  const iv = setInterval(() => {
    const build = buildQueues.get(buildId);
    if (!build) {
      send({ type: 'error', message: 'Build session not found.' });
      clearInterval(iv); res.end();
      return;
    }

    // Stream newly built nodes to client
    while (build.emittedCount < build.nodes.length) {
      const n = build.nodes[build.emittedCount++];
      send({
        type:  'node',
        node:  { id: n.id, title: n.title, summary: n.summary, description: n.description },
        index: build.emittedCount - 1,
        total: build.chunks.length,
      });
    }

    if (build.status === 'complete') {
      send({ type: 'complete', sessionId: buildId, total: build.nodes.length });
      clearInterval(iv); res.end();
      buildQueues.delete(buildId);
    } else if (build.status === 'error') {
      send({ type: 'error', message: build.error || 'Build failed.' });
      clearInterval(iv); res.end();
      buildQueues.delete(buildId);
    }
  }, 300);

  req.on('close', () => clearInterval(iv));
});

// ── POST /ai-rag-query ────────────────────────────────────────────────────────
router.post('/ai-rag-query', async (req, res) => {
  try {
    const { sessionId, question } = req.body;
    if (!sessionId || !String(question || '').trim()) {
      return res.status(400).json({ error: 'sessionId and question are required.' });
    }

    const session = ragSessions.get(sessionId);
    if (!session) {
      return res.status(404).json({
        error: 'Session expired or not found. Please re-upload your PDF to start a new session.',
      });
    }

    const { graph } = session;
    const q         = String(question).trim();
    const apiKey    = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;

    if (!apiKey) {
      // Local keyword-search fallback
      const qLow  = q.toLowerCase();
      const words = qLow.split(/\s+/).filter(w => w.length > 2);
      const hits  = graph.nodes
        .map(n => {
          const text = (n.rawText + ' ' + n.title + ' ' + n.summary).toLowerCase();
          const score = words.reduce((s, w) => s + (text.match(new RegExp(w, 'g')) || []).length, 0);
          return { n, score };
        })
        .filter(h => h.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map(h => h.n);

      if (!hits.length) {
        return res.json({
          answer:  'The document does not appear to contain information relevant to your question.',
          sources: [],
        });
      }
      const excerpt = hits.map(n => `[${n.id}: ${n.title}]\n${n.rawText.substring(0, 500)}`).join('\n\n---\n\n');
      return res.json({
        answer:  `Based on the document content:\n\n${excerpt}`,
        sources: hits.map(n => ({ id: n.id, title: n.title, summary: n.summary })),
      });
    }

    // ── Step 1: Identify relevant nodes from summaries ────────────────────────
    const summaryList = graph.nodes.map(n => `${n.id}: ${n.title} — ${n.summary}`).join('\n');
    let relevantIds   = [];
    try {
      const selRes = await axios.post('https://api.mistral.ai/v1/chat/completions', {
        model: 'mistral-small-latest', temperature: 0,
        messages: [{
          role: 'user',
          content:
            `Which node IDs below are most relevant to answer this question?\n` +
            `Return ONLY a JSON array of IDs, e.g. ["node-001","node-003"]. Select up to 5 nodes.\n\n` +
            `Question: ${q}\n\nNodes:\n${summaryList}`,
        }],
      }, { headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, timeout: 12000 });

      const c = selRes.data?.choices?.[0]?.message?.content || '';
      const s = c.indexOf('['), e = c.lastIndexOf(']');
      if (s !== -1 && e > s) relevantIds = JSON.parse(c.slice(s, e + 1));
    } catch { /* fallback below */ }

    // Keyword fallback for node selection
    if (!relevantIds.length) {
      const qLow = q.toLowerCase();
      relevantIds = graph.nodes
        .filter(n =>
          n.summary.toLowerCase().includes(qLow.split(' ')[0]) ||
          n.title.toLowerCase().includes(qLow.split(' ')[0])
        )
        .slice(0, 4)
        .map(n => n.id);
      if (!relevantIds.length) relevantIds = graph.nodes.slice(0, 3).map(n => n.id);
    }

    // ── Step 2: Collect exact raw text from relevant nodes ────────────────────
    const relevantNodes = graph.nodes.filter(n => relevantIds.includes(n.id)).slice(0, 5);
    const context       = relevantNodes
      .map(n => `[${n.id}: ${n.title}]\n${n.rawText}`)
      .join('\n\n---\n\n');

    // ── Step 3: Generate grounded answer ──────────────────────────────────────
    const ansRes = await axios.post('https://api.mistral.ai/v1/chat/completions', {
      model: 'mistral-small-latest', temperature: 0.1,
      messages: [
        {
          role: 'system',
          content:
            'You are a precise PDF question-answering assistant. ' +
            'Answer questions using ONLY the provided document excerpts. ' +
            'Quote exact phrases from the document when possible. ' +
            'Cite source nodes inline as [node-XXX]. ' +
            'If the answer is not present in the excerpts, say exactly: "Not found in this document."',
        },
        {
          role: 'user',
          content: `Document excerpts:\n${context}\n\nQuestion: ${q}`,
        },
      ],
    }, { headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, timeout: 18000 });

    const answer  = ansRes.data?.choices?.[0]?.message?.content || 'No answer generated.';
    const sources = relevantNodes.map(n => ({ id: n.id, title: n.title, summary: n.summary }));

    // Refresh session TTL on activity
    session.createdAt = Date.now();

    return res.json({ answer, sources });
  } catch (err) {
    console.error('RAG query error:', err);
    res.status(500).json({ error: 'Failed to answer question: ' + err.message });
  }
});

// ── GET /ai-rag-graph?sessionId=xxx  (full graph with rawText for cache/export) ─
router.get('/ai-rag-graph', (req, res) => {
  const { sessionId } = req.query;
  if (!sessionId) return res.status(400).json({ error: 'sessionId required.' });
  const session = ragSessions.get(sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found or expired.' });
  const { graph } = session;
  res.json({
    version:    '1.0',
    id:         graph.id,
    fileName:   graph.fileName,
    pageCount:  graph.pageCount,
    totalChars: graph.totalChars || 0,
    exportedAt: new Date().toISOString(),
    nodes: graph.nodes.map(n => ({
      id:          n.id,
      title:       n.title,
      summary:     n.summary,
      description: n.description,
      rawText:     n.rawText,
    })),
  });
});

// ── GET /ai-rag-export?sessionId=xxx  (ZIP: graph.json + original PDF) ────────
router.get('/ai-rag-export', async (req, res) => {
  try {
    const { sessionId } = req.query;
    if (!sessionId) return res.status(400).send('sessionId required.');
    const session = ragSessions.get(sessionId);
    if (!session) return res.status(404).send('Session not found or expired.');
    const { graph, pdfBuffer } = session;

    const zip = new JSZip();
    const graphExport = {
      version:    '1.0',
      fileName:   graph.fileName,
      pageCount:  graph.pageCount,
      totalChars: graph.totalChars || 0,
      exportedAt: new Date().toISOString(),
      nodes: graph.nodes.map(n => ({
        id:          n.id,
        title:       n.title,
        summary:     n.summary,
        description: n.description,
        rawText:     n.rawText,
      })),
    };
    zip.file('graph.json', JSON.stringify(graphExport, null, 2));
    if (pdfBuffer) zip.file(graph.fileName, pdfBuffer);

    const buf = await zip.generateAsync({
      type: 'nodebuffer', compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    const base = graph.fileName.replace(/\.pdf$/i, '');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${base}-rag-export.zip"`);
    res.send(buf);
  } catch (err) {
    console.error('RAG export error:', err);
    res.status(500).send('Export failed: ' + err.message);
  }
});

// ── POST /ai-rag-restore  (restore session from exported / cached graph) ──────
router.post('/ai-rag-restore', express.json({ limit: '12mb' }), async (req, res) => {
  try {
    const { graph: g } = req.body;
    if (!g || !Array.isArray(g.nodes) || !g.nodes.length) {
      return res.status(400).json({ error: 'Invalid or empty graph data.' });
    }
    const newId = uuidv4();
    const graph = {
      id:         newId,
      fileName:   String(g.fileName  || 'restored.pdf'),
      pageCount:  Number(g.pageCount || 0),
      totalChars: Number(g.totalChars || 0),
      nodes: g.nodes.map((n, i) => ({
        id:          String(n.id          || `node-${String(i + 1).padStart(3, '0')}`),
        title:       String(n.title       || `Section ${i + 1}`).slice(0, 120),
        summary:     String(n.summary     || '').slice(0, 500),
        description: String(n.description || '').slice(0, 350),
        rawText:     String(n.rawText     || n.summary || '').slice(0, 2000),
      })),
      createdAt: Date.now(),
    };
    ragSessions.set(newId, { graph, createdAt: Date.now() });
    res.json({ sessionId: newId, total: graph.nodes.length, fileName: graph.fileName });
  } catch (err) {
    console.error('RAG restore error:', err);
    res.status(500).json({ error: 'Restore failed: ' + err.message });
  }
});

module.exports = router;
