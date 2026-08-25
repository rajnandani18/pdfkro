const express = require('express');
const multer = require('multer');
const JSZip = require('jszip');
const axios = require('axios');
const { PDFDocument, StandardFonts, degrees, rgb } = require('pdf-lib');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// ─── Utilities ──────────────────────────────────────────────────────────────

function normalizeStr(s) {
  return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '000000');
  return m
    ? { r: parseInt(m[1], 16) / 255, g: parseInt(m[2], 16) / 255, b: parseInt(m[3], 16) / 255 }
    : { r: 0, g: 0, b: 0 };
}

function getTextCoords(position, width, height, textWidth, fontSize) {
  const mg = 20;
  const map = {
    'top-left':      { x: mg,                                    y: height - mg - fontSize },
    'top-center':    { x: Math.max(0, (width - textWidth) / 2),  y: height - mg - fontSize },
    'top-right':     { x: Math.max(0, width - mg - textWidth),   y: height - mg - fontSize },
    'middle-left':   { x: mg,                                    y: height / 2 - fontSize / 2 },
    'middle-center': { x: Math.max(0, (width - textWidth) / 2),  y: height / 2 - fontSize / 2 },
    'middle-right':  { x: Math.max(0, width - mg - textWidth),   y: height / 2 - fontSize / 2 },
    'bottom-left':   { x: mg,                                    y: mg + fontSize },
    'bottom-center': { x: Math.max(0, (width - textWidth) / 2),  y: mg + fontSize },
    'bottom-right':  { x: Math.max(0, width - mg - textWidth),   y: mg + fontSize },
  };
  return map[position] || map['middle-center'];
}

function parsePageNums(expression, maxPages) {
  const set = new Set();
  if (!expression) return [];
  const parts = String(expression).replace(/and/gi, ',').split(',').map(s => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (/^\d+\s*-\s*\d+$/.test(part)) {
      const [a, b] = part.split('-').map(v => parseInt(v, 10));
      if (isNaN(a) || isNaN(b)) continue;
      for (let p = Math.min(a, b); p <= Math.min(maxPages, Math.max(a, b)); p++) set.add(p);
    } else {
      const p = parseInt(part, 10);
      if (!isNaN(p) && p >= 1 && p <= maxPages) set.add(p);
    }
  }
  return Array.from(set);
}

function normalizeCommand(text) {
  return (text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Convert ordinal words/suffixes to plain integers before parsing
function normalizeOrdinals(text) {
  return (text || '')
    .replace(/\bfirst\b/gi,   '1').replace(/\bsecond\b/gi, '2')
    .replace(/\bthird\b/gi,   '3').replace(/\bfourth\b/gi, '4')
    .replace(/\bfifth\b/gi,   '5').replace(/\bsixth\b/gi,  '6')
    .replace(/\bseventh\b/gi, '7').replace(/\beighth\b/gi, '8')
    .replace(/\bninth\b/gi,   '9').replace(/\btenth\b/gi,  '10')
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/gi, '$1');
}

// Resolve color name to hex (used by local parser)
function colorNameToHex(str) {
  const map = {
    red:'#ff0000', blue:'#0000ff', green:'#008000', yellow:'#ffff00',
    black:'#000000', white:'#ffffff', gray:'#808080', grey:'#808080',
    orange:'#ff8c00', pink:'#ff69b4', purple:'#800080', cyan:'#00bcd4',
  };
  const s = (str || '').toLowerCase().trim();
  return map[s] || null;
}

function parsePagesToDelete(commandText, maxPages) {
  const matches = [];

  // Pattern A: "remove pages 2, 3" — verb + page-keyword + numbers
  const regA = /(remove|delete|erase|drop|eliminate|cut\s+out?)\s[^\n.]*?(?:page|pages)\s+([\d][\d\s,\-and]*)/gi;
  let m;
  while ((m = regA.exec(commandText)) !== null) matches.push(...parsePageNums(m[2], maxPages));

  // Pattern B: "remove 2 and 3 page" — verb + numbers + page-keyword
  const regB = /(remove|delete|erase|drop|eliminate|cut\s+out?)\s+([\d][\d\s,\-and]*?)\s+(?:page|pages)\b/gi;
  while ((m = regB.exec(commandText)) !== null) matches.push(...parsePageNums(m[2], maxPages));

  // Pattern C: "remove the last page" / "delete last page"
  if (/(remove|delete|erase|drop)\s+(the\s+)?last\s+page/i.test(commandText) && maxPages > 0) {
    matches.push(maxPages);
  }

  return Array.from(new Set(matches)).sort((a, b) => b - a);
}

// Strip trailing noise like "in yellow color", "on all pages", "at 45 degrees"
function stripWatermarkNoise(s) {
  return (s || '')
    .replace(/\s+(?:in\s+\w+\s+color|in\s+\w+\s+colour|in\s+\w+|color\s+\w+|colour\s+\w+)\s*$/i, '')
    .replace(/\s+(?:on\s+all\s+pages?|on\s+every\s+page|diagonally|at\s+\d+\s+deg(?:ree)?s?)\s*$/i, '')
    .trim();
}

function parseWatermarkText(commandText) {
  const normalized = normalizeCommand(commandText);
  if (!normalized.includes('watermark')) return null;

  // 1. Quoted: watermark "My Text" or watermark 'My Text'
  const quoted = commandText.match(/watermark[^"']*["']([^"']+)["']/i);
  if (quoted) return quoted[1].trim();

  // 2. Arrow/colon syntax: "watermark name -> X" or "watermark name: X" or "watermark text: X"
  const arrowMatch = commandText.match(/watermark[^\n]*?(?:name|text|label|saying|as)\s*[-=:>]+\s*([\w][\w .'-]{0,60})/i);
  if (arrowMatch) return stripWatermarkNoise(arrowMatch[1]);

  // 3. "watermark named X"
  const namedMatch = commandText.match(/watermark\s+named?\s+([\w][\w .'-]{0,60})/i);
  if (namedMatch) return stripWatermarkNoise(namedMatch[1]);

  // 4. Plain: "watermark DRAFT" — stop before prepositions/noise words
  const plain = commandText.match(
    /watermark\s+(?:the\s+)?(?:text\s+|word\s+)?([A-Za-z0-9][A-Za-z0-9 _.-]{0,50}?)\s*(?:$|\s+(?:on|in|to|at|for|with|color|colour|all|every|each|diag|opac|the\s+pdf))/i
  );
  if (plain) return stripWatermarkNoise(plain[1]);

  // 5. Last resort: grab word(s) after 'watermark'
  const fallback = commandText.match(/watermark\s+([A-Za-z0-9][A-Za-z0-9 _.-]{0,40})/i);
  if (fallback) return stripWatermarkNoise(fallback[1]);

  return 'CONFIDENTIAL';
}

function parseWatermarkColor(commandText) {
  const colors = 'red|blue|green|yellow|black|white|gray|grey|orange|pink|purple|cyan';
  // Most explicit: "in X color" / "in X colour"
  let m = commandText.match(new RegExp(`in\\s+(${colors})\\s+colou?r`, 'i'));
  if (m) return colorNameToHex(m[1]);
  // "color X" / "colour X"
  m = commandText.match(new RegExp(`colou?r\\s+(${colors})\\b`, 'i'));
  if (m) return colorNameToHex(m[1]);
  // "in X" where X is a color (at end of clause)
  m = commandText.match(new RegExp(`\\bin\\s+(${colors})\\b`, 'i'));
  if (m) return colorNameToHex(m[1]);
  return null;
}

function parseRotateInstructions(commandText, maxPages) {
  const normalized = normalizeCommand(commandText);
  if (!/(rotate|flip|turn)/.test(normalized)) return null;

  // angle
  let angle = 90;
  const angleMatch = normalized.match(/(90|180|270)/);
  if (angleMatch) {
    angle = parseInt(angleMatch[1], 10);
  } else if (/(counterclockwise|anti\s*clockwise|anticlockwise|\bleft\b)/.test(normalized)) {
    angle = 270;
  } else if (/(clockwise|\bright\b)/.test(normalized)) {
    angle = 90;
  } else if (/upside.?down|180/.test(normalized)) {
    angle = 180;
  }

  const pages = [];
  // Pattern A: "rotate page(s) 1, 2"
  const regA = /(rotate|flip|turn)[^\n.]*?(?:page|pages)\s+([\d][\d\s,\-and]*)/gi;
  let m;
  while ((m = regA.exec(commandText)) !== null) pages.push(...parsePageNums(m[2], maxPages));
  // Pattern B: "rotate 1 and 2 page"
  const regB = /(rotate|flip|turn)\s+([\d][\d\s,\-and]*?)\s+(?:page|pages)\b/gi;
  while ((m = regB.exec(commandText)) !== null) pages.push(...parsePageNums(m[2], maxPages));

  return {
    angle,
    pages: Array.from(new Set(pages)).sort((a, b) => b - a),
    rotateAll: /(rotate|flip|turn)\s+all/.test(normalized) || pages.length === 0,
  };
}

function parsePageNumberInstructions(commandText) {
  const normalized = normalizeCommand(commandText);
  const hasPageNumbers = /(page number|page numbers|number pages|add numbers?)/.test(normalized);
  if (!hasPageNumbers) {
    return null;
  }

  let startFrom = 1;
  const startMatch = normalized.match(/(?:start(?:ing)?\s+from|from)\s+(\d+)/);
  if (startMatch) {
    startFrom = parseInt(startMatch[1], 10);
  }

  return {
    startFrom: Number.isNaN(startFrom) ? 1 : startFrom,
  };
}

function parseSplitRanges(commandText, maxPages) {
  const normalized = normalizeCommand(commandText);
  if (!normalized.includes('split')) {
    return [];
  }

  const splitClauseMatch = commandText.match(/split[^\n\.]*/i);
  const clause = splitClauseMatch ? splitClauseMatch[0] : commandText;
  const rangeMatches = clause.match(/\d+\s*-\s*\d+/g) || [];

  if (!rangeMatches.length) {
    return [];
  }

  const ranges = [];
  for (const token of rangeMatches) {
    const [startRaw, endRaw] = token.split('-').map((value) => parseInt(value.trim(), 10));
    if (Number.isNaN(startRaw) || Number.isNaN(endRaw)) continue;
    const start = Math.max(1, Math.min(startRaw, endRaw));
    const end = Math.min(maxPages, Math.max(startRaw, endRaw));
    if (start <= end) {
      ranges.push([start, end]);
    }
  }

  return ranges;
}

function parseSplitEvery(commandText, maxPages) {
  const normalized = normalizeCommand(commandText);
  const match = normalized.match(/split\s+every\s+(\d+)\s+pages?/);
  if (!match) {
    return [];
  }

  const chunkSize = parseInt(match[1], 10);
  if (Number.isNaN(chunkSize) || chunkSize < 1) {
    return [];
  }

  const ranges = [];
  for (let start = 1; start <= maxPages; start += chunkSize) {
    const end = Math.min(maxPages, start + chunkSize - 1);
    ranges.push([start, end]);
  }

  return ranges;
}

// ─── Local Command Parser ───────────────────────────────────────────────────

function localParseCommand(text, maxPages) {
  const ops = [];
  // normalise ordinals first so regex patterns work on plain numbers
  text = normalizeOrdinals(text);
  const n = normalizeCommand(text);

  // deletePages
  const toDelete = parsePagesToDelete(text, maxPages);
  const hasDelLast = /(remove|delete|erase|drop)\s+(the\s+)?last\s+page/i.test(text);
  if (toDelete.length > 0 || hasDelLast) {
    const basePages = hasDelLast ? toDelete.filter(p => p !== maxPages) : toDelete;
    const lbl = basePages.length
      ? `Delete pages: ${basePages.join(', ')}${hasDelLast ? ' + last' : ''}`
      : 'Delete last page';
    ops.push({ type: 'deletePages', label: lbl, params: { pages: basePages, deleteLastPage: hasDelLast } });
  }

  // rotate
  if (/(rotate|flip|turn)\b/.test(n)) {
    const r = parseRotateInstructions(text, maxPages);
    if (r) ops.push({ type: 'rotate', label: `Rotate ${r.rotateAll ? 'all pages' : 'pages ' + r.pages.join(',')} by ${r.angle}°`, params: r });
  }

  // watermark
  const wmText = parseWatermarkText(text);
  if (wmText) {
    const wmColor = parseWatermarkColor(text) || '#ff0000';
    ops.push({ type: 'watermark', label: `Watermark: "${wmText}"`, params: { text: wmText, opacity: 0.25, color: wmColor, diagonal: true } });
  }

  // pageNumbers
  const pn = parsePageNumberInstructions(text);
  if (pn) {
    ops.push({ type: 'pageNumbers', label: `Page numbers from ${pn.startFrom}`, params: { ...pn, position: 'bottom-center', color: '#444444', fontSize: 11, prefix: '', suffix: '' } });
  }

  // insertText
  const itMatch = text.match(/(?:insert|stamp|add)\s+(?:text\s+)?["']?([^"',\n]{1,60})["']?\s+(?:at|on|to)\s+(top|bottom|middle|center)[- ]?(left|center|right)?/i);
  if (itMatch) {
    const itTxt = itMatch[1].trim();
    const vMap = { top: 'top', bottom: 'bottom', middle: 'middle', center: 'middle' };
    const hMap = { left: 'left', center: 'center', right: 'right' };
    const v = vMap[itMatch[2]?.toLowerCase()] || 'middle';
    const h = hMap[itMatch[3]?.toLowerCase()] || 'center';
    ops.push({ type: 'insertText', label: `Insert "${itTxt}"`, params: { text: itTxt, allPages: true, targetPages: [], position: `${v}-${h}`, fontSize: 14, color: '#000000', opacity: 1, bold: false } });
  }

  // addBlankPage — handles: "add blank page at N", "add blank page in Nth page", "insert blank page at position N"
  const blankMatch = n.match(/(?:add|insert)\s+(?:a\s+)?blank\s+page(?:\s+(?:at|in|after)\s+(?:position\s+|page\s+)?(\d+))?/);
  if (blankMatch) {
    const pos = blankMatch[1] ? parseInt(blankMatch[1], 10) : (maxPages > 0 ? maxPages + 1 : 1);
    ops.push({ type: 'addBlankPage', label: `Blank page at position ${pos}`, params: { position: pos } });
  }

  // reorderPages
  const reorderMatch = n.match(/reorder\s+pages?\s+([\d\s,]+)/);
  if (reorderMatch) {
    const order = reorderMatch[1].trim().split(/[\s,]+/).map(Number).filter(v => !isNaN(v) && v >= 1);
    if (order.length) ops.push({ type: 'reorderPages', label: `Reorder: ${order.join(' → ')}`, params: { order } });
  }

  // split
  const everyMatch = n.match(/split\s+every\s+(\d+)\s+pages?/);
  if (everyMatch) {
    const splitEvery = parseInt(everyMatch[1], 10);
    ops.push({ type: 'split', label: `Split every ${splitEvery} pages`, params: { ranges: [], splitEvery } });
  } else {
    const splitRanges = parseSplitRanges(text, maxPages);
    if (splitRanges.length) ops.push({ type: 'split', label: `Split: ${splitRanges.map(r => r.join('-')).join(', ')}`, params: { ranges: splitRanges, splitEvery: null } });
  }

  // compress
  if (/(compress|optimize|reduce\s+size|shrink\s+pdf)/.test(n)) {
    ops.push({ type: 'compress', label: 'Compress & optimize PDF', params: { removeMetadata: false } });
  }

  // mergePdfs
  if (/(merge|combine|join)\s+(all\s+)?(pdf|files?|documents?)/.test(n) || /^merge\s*pdf/i.test(n)) {
    ops.push({ type: 'mergePdfs', label: 'Merge all PDFs into one', params: { outputName: 'merged' } });
  }

  return ops;
}

// Resolve color name OR hex string → validated hex (used by normalizeOps)
function resolveColor(val, fallback) {
  if (!val) return fallback;
  if (/^#[0-9a-f]{6}$/i.test(val)) return val;
  return colorNameToHex(val) || fallback;
}

function normalizeOps(ops, maxPages) {
  if (!Array.isArray(ops)) return [];
  const mp = maxPages || 9999;
  return ops.map(op => {
    if (!op || !op.type) return null;
    const p = op.params || {};
    const label = op.label || op.type;
    switch (op.type) {
      case 'deletePages': return { type: op.type, label, params: {
        pages: (p.pages || []).map(Number).filter(n => !isNaN(n) && n >= 1 && n <= mp),
        deleteLastPage: Boolean(p.deleteLastPage),
      }};
      case 'rotate': return { type: op.type, label, params: {
        angle: [90, 180, 270].includes(Number(p.angle)) ? Number(p.angle) : 90,
        pages: (p.pages || []).map(Number).filter(n => !isNaN(n) && n >= 1 && n <= mp),
        rotateAll: Boolean(p.rotateAll),
      }};
      case 'watermark': return { type: op.type, label, params: {
        text:    String(p.text || 'CONFIDENTIAL').trim(),
        color:   resolveColor(p.color, '#ff0000'),
        opacity: (typeof p.opacity === 'number' && p.opacity >= 0 && p.opacity <= 1) ? p.opacity : 0.25,
        diagonal: p.diagonal !== false,
      }};
      case 'pageNumbers': return { type: op.type, label, params: {
        startFrom: Math.max(1, parseInt(p.startFrom, 10) || 1),
        position:  p.position || 'bottom-center',
        prefix:    String(p.prefix  || ''),
        suffix:    String(p.suffix  || ''),
        fontSize:  Math.max(6, Math.min(72, parseInt(p.fontSize, 10) || 11)),
        color:     resolveColor(p.color, '#444444'),
      }};
      case 'insertText': return { type: op.type, label, params: {
        text:        String(p.text || '').trim(),
        targetPages: (p.targetPages || []).map(Number).filter(n => !isNaN(n) && n >= 1),
        allPages:    Boolean(p.allPages),
        position:    p.position || 'middle-center',
        fontSize:    Math.max(6, Math.min(200, parseInt(p.fontSize, 10) || 14)),
        color:       resolveColor(p.color, '#000000'),
        opacity:     (typeof p.opacity === 'number') ? Math.min(1, Math.max(0, p.opacity)) : 1,
        bold:        Boolean(p.bold),
      }};
      case 'addBlankPage': return { type: op.type, label, params: { position: Math.max(1, parseInt(p.position, 10) || mp + 1) }};
      case 'reorderPages': return { type: op.type, label, params: {
        order: (p.order || []).map(Number).filter(n => !isNaN(n) && n >= 1 && n <= mp),
      }};
      case 'split': return { type: op.type, label, params: {
        ranges: (p.ranges || []).map(pair => {
          if (!Array.isArray(pair) || pair.length !== 2) return null;
          const [a, b] = pair.map(Number);
          if (isNaN(a) || isNaN(b)) return null;
          const lo = Math.max(1, Math.min(a, b)), hi = Math.min(mp, Math.max(a, b));
          return lo <= hi ? [lo, hi] : null;
        }).filter(Boolean),
        splitEvery: p.splitEvery ? Math.max(1, parseInt(p.splitEvery, 10)) : null,
      }};
      case 'compress':  return { type: op.type, label, params: { removeMetadata: Boolean(p.removeMetadata) }};
      case 'mergePdfs': return { type: op.type, label, params: { outputName: String(p.outputName || 'merged').trim() || 'merged' }};
      default: return null;
    }
  }).filter(Boolean);
}

// ─── Mistral Native Tool Definitions (Function Calling API) ────────────────
const PDF_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'deletePages',
      description: 'Remove or delete specific pages from the PDF. Use for: remove, delete, erase, drop, eliminate pages.',
      parameters: {
        type: 'object',
        properties: {
          pages: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Page numbers to delete (1-indexed). E.g. [2,3] to delete pages 2 and 3. Empty array if only deleting last page.'
          },
          deleteLastPage: {
            type: 'boolean',
            description: 'true if the user wants to delete the last page of the document'
          }
        },
        required: ['pages', 'deleteLastPage']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'rotatePDF',
      description: 'Rotate pages in the PDF. clockwise/right=90, upside-down=180, counter-clockwise/left=270. Use flip/turn as rotate synonyms.',
      parameters: {
        type: 'object',
        properties: {
          angle: {
            type: 'integer',
            enum: [90, 180, 270],
            description: 'Rotation angle: 90=clockwise/right, 180=upside-down, 270=counter-clockwise/left'
          },
          pages: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Specific page numbers to rotate (1-indexed). Empty array if rotating all pages.'
          },
          rotateAll: {
            type: 'boolean',
            description: 'true to rotate all pages (use when no specific pages mentioned)'
          }
        },
        required: ['angle', 'pages', 'rotateAll']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'addWatermark',
      description: 'Add a text watermark to PDF pages. Syntax variants: "name -> X" or "name: X" means text=X. Strip color words from the watermark text itself.',
      parameters: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            description: 'The watermark text only (no color words). From: quoted text, "name -> X", "name: X", "named X", or plain word after watermark keyword.'
          },
          color: {
            type: 'string',
            description: 'Hex color. Map: yellow=#ffff00, red=#ff0000, blue=#0000ff, green=#008000, black=#000000, white=#ffffff, gray=#808080, orange=#ff8c00, pink=#ff69b4, purple=#800080, cyan=#00bcd4. Default #ff0000.'
          },
          opacity: {
            type: 'number',
            description: 'Opacity 0.0-1.0. Default 0.3.'
          },
          diagonal: {
            type: 'boolean',
            description: 'Display diagonally across page. Default true.'
          }
        },
        required: ['text', 'color', 'diagonal']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'addPageNumbers',
      description: 'Add automatic page numbers to every page of the PDF.',
      parameters: {
        type: 'object',
        properties: {
          startFrom: { type: 'integer', description: 'Starting page number. Default 1.' },
          position: {
            type: 'string',
            enum: ['top-left','top-center','top-right','bottom-left','bottom-center','bottom-right'],
            description: 'Where to place the page number on the page. Default bottom-center.'
          },
          prefix: { type: 'string', description: 'Text before the number, e.g. "Page "' },
          suffix: { type: 'string', description: 'Text after the number, e.g. " of 10"' },
          fontSize: { type: 'integer', description: 'Font size. Default 11.' },
          color: { type: 'string', description: 'Hex color. Default #444444.' }
        },
        required: ['startFrom', 'position']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'insertText',
      description: 'Stamp or insert custom text at a specific position on PDF pages.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Text content to insert on the page.' },
          allPages: { type: 'boolean', description: 'Add text to all pages. Default true.' },
          targetPages: { type: 'array', items: { type: 'integer' }, description: 'Specific page numbers if not all pages.' },
          position: {
            type: 'string',
            enum: ['top-left','top-center','top-right','middle-left','middle-center','middle-right','bottom-left','bottom-center','bottom-right'],
            description: 'Position on page. Default middle-center.'
          },
          fontSize: { type: 'integer', description: 'Font size. Default 14.' },
          color: { type: 'string', description: 'Hex color. Default #000000.' },
          bold: { type: 'boolean', description: 'Bold font.' }
        },
        required: ['text', 'allPages', 'position']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'addBlankPage',
      description: 'Insert a blank page at a specific position. "in Nth page" means position=N. "after page N" means position=N+1.',
      parameters: {
        type: 'object',
        properties: {
          position: { type: 'integer', description: 'Insert blank page at this 1-based position. Pages at this position and after shift right by one.' }
        },
        required: ['position']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'reorderPages',
      description: 'Rearrange the order of pages in the PDF.',
      parameters: {
        type: 'object',
        properties: {
          order: {
            type: 'array',
            items: { type: 'integer' },
            description: 'New page order as original page numbers. E.g. [3,1,2] puts original page 3 first, then 1, then 2.'
          }
        },
        required: ['order']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'splitPDF',
      description: 'Split the PDF into multiple separate documents by page ranges or equal chunks.',
      parameters: {
        type: 'object',
        properties: {
          ranges: {
            type: 'array',
            items: { type: 'array', items: { type: 'integer' } },
            description: 'Array of [start,end] page ranges. E.g. [[1,3],[4,8]] creates two documents. Use instead of splitEvery for specific ranges.'
          },
          splitEvery: {
            type: 'integer',
            description: 'Split into equal chunks of this many pages each. E.g. 3 means each part has 3 pages. Use instead of ranges.'
          }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'compressPDF',
      description: 'Compress and optimize the PDF to reduce file size.',
      parameters: {
        type: 'object',
        properties: {
          removeMetadata: { type: 'boolean', description: 'Also strip document metadata (title, author, etc). Default false.' }
        },
        required: ['removeMetadata']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'mergePDFs',
      description: 'Merge or combine all uploaded PDF files into a single document.',
      parameters: {
        type: 'object',
        properties: {
          outputName: { type: 'string', description: 'Filename for the merged output without extension. Default "merged".' }
        },
        required: ['outputName']
      }
    }
  },
];

// ─── Convert a single tool call → internal op object ────────────────────────
function toolCallToOp(fnName, params, maxPages) {
  const mp = maxPages || 9999;
  switch (fnName) {
    case 'deletePages':
      return {
        type: 'deletePages',
        label: `Delete pages${(params.pages || []).length ? ' ' + params.pages.join(', ') : ''}${params.deleteLastPage ? ' + last' : ''}`,
        params: {
          pages: (params.pages || []).map(Number).filter(n => !isNaN(n) && n >= 1 && n <= mp),
          deleteLastPage: Boolean(params.deleteLastPage),
        },
      };
    case 'rotatePDF':
      return {
        type: 'rotate',
        label: `Rotate ${params.rotateAll ? 'all pages' : 'pages ' + (params.pages || []).join(',')} by ${params.angle}°`,
        params: {
          angle: [90, 180, 270].includes(Number(params.angle)) ? Number(params.angle) : 90,
          pages: (params.pages || []).map(Number).filter(n => !isNaN(n) && n >= 1 && n <= mp),
          rotateAll: Boolean(params.rotateAll),
        },
      };
    case 'addWatermark':
      return {
        type: 'watermark',
        label: `Watermark: "${params.text}"`,
        params: {
          text: String(params.text || 'CONFIDENTIAL').trim(),
          color: resolveColor(params.color, '#ff0000'),
          opacity: (typeof params.opacity === 'number') ? Math.min(1, Math.max(0, params.opacity)) : 0.3,
          diagonal: params.diagonal !== false,
        },
      };
    case 'addPageNumbers':
      return {
        type: 'pageNumbers',
        label: `Page numbers from ${params.startFrom || 1}`,
        params: {
          startFrom: Math.max(1, parseInt(params.startFrom, 10) || 1),
          position: params.position || 'bottom-center',
          prefix: String(params.prefix || ''),
          suffix: String(params.suffix || ''),
          fontSize: Math.max(6, Math.min(72, parseInt(params.fontSize, 10) || 11)),
          color: resolveColor(params.color, '#444444'),
        },
      };
    case 'insertText':
      return {
        type: 'insertText',
        label: `Insert: "${params.text}"`,
        params: {
          text: String(params.text || '').trim(),
          allPages: params.allPages !== false,
          targetPages: (params.targetPages || []).map(Number).filter(n => !isNaN(n) && n >= 1),
          position: params.position || 'middle-center',
          fontSize: Math.max(6, Math.min(200, parseInt(params.fontSize, 10) || 14)),
          color: resolveColor(params.color, '#000000'),
          opacity: (typeof params.opacity === 'number') ? Math.min(1, Math.max(0, params.opacity)) : 1,
          bold: Boolean(params.bold),
        },
      };
    case 'addBlankPage':
      return {
        type: 'addBlankPage',
        label: `Blank page at position ${params.position}`,
        params: { position: Math.max(1, parseInt(params.position, 10) || mp + 1) },
      };
    case 'reorderPages':
      return {
        type: 'reorderPages',
        label: `Reorder: ${(params.order || []).join(' → ')}`,
        params: { order: (params.order || []).map(Number).filter(n => !isNaN(n) && n >= 1 && n <= mp) },
      };
    case 'splitPDF':
      return {
        type: 'split',
        label: params.splitEvery ? `Split every ${params.splitEvery} pages` : `Split: ${(params.ranges || []).map(r => r.join('-')).join(', ')}`,
        params: {
          ranges: (params.ranges || []).map(pair => {
            if (!Array.isArray(pair) || pair.length < 2) return null;
            const [a, b] = [Number(pair[0]), Number(pair[1])];
            if (isNaN(a) || isNaN(b)) return null;
            const lo = Math.max(1, Math.min(a, b)), hi = Math.min(mp, Math.max(a, b));
            return lo <= hi ? [lo, hi] : null;
          }).filter(Boolean),
          splitEvery: params.splitEvery ? Math.max(1, parseInt(params.splitEvery, 10)) : null,
        },
      };
    case 'compressPDF':
      return { type: 'compress', label: 'Compress & optimize', params: { removeMetadata: Boolean(params.removeMetadata) } };
    case 'mergePDFs':
      return { type: 'mergePdfs', label: 'Merge all PDFs', params: { outputName: String(params.outputName || 'merged').trim() || 'merged' } };
    default:
      return null;
  }
}

// ─── Mistral Agentic Tool-Calling Parser (Layer 1 — most reliable) ───────────
async function parseWithMistralAgent(text, maxPages) {
  const apiKey = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;
  if (!apiKey) return null;

  const systemPrompt = [
    'You are a PDF editing assistant. The user describes what they want to do to their PDF.',
    'Call ALL the tool functions that correspond to operations mentioned by the user — in the order they are mentioned.',
    '',
    'CONVERSION RULES:',
    '- Ordinals → integers: 1st=1, 2nd=2, 3rd=3, 4th=4, 5th=5, 6th=6, 7th=7, 8th=8, 9th=9, 10th=10',
    '- Word numbers: first=1, second=2, third=3, fourth=4, fifth=5',
    '- Color names → hex: yellow=#ffff00, red=#ff0000, blue=#0000ff, green=#008000, black=#000000,',
    '  white=#ffffff, gray=#808080, orange=#ff8c00, pink=#ff69b4, purple=#800080, cyan=#00bcd4',
    '- Watermark text from "name -> X", "name: X", "named X", quoted text, or plain word after keyword',
    '- Strip color/position words from watermark text (e.g. "CONFIDENTIAL in red" → text="CONFIDENTIAL")',
    '- "add blank page in 2nd page" → addBlankPage position=2',
    '- "after page N" → addBlankPage position=N+1',
    '- "rotate all" or no specific page → rotateAll=true',
    maxPages > 0 ? `- The PDF currently has ${maxPages} pages` : '',
  ].filter(Boolean).join('\n');

  try {
    const res = await axios.post('https://api.mistral.ai/v1/chat/completions', {
      model: 'mistral-small-latest',
      temperature: 0,
      tools: PDF_TOOLS,
      tool_choice: 'auto',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: text },
      ],
    }, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 20000,
    });

    const message = res.data?.choices?.[0]?.message;
    if (!message || !Array.isArray(message.tool_calls) || message.tool_calls.length === 0) return null;

    const ops = [];
    for (const call of message.tool_calls) {
      const fnName = call.function?.name;
      if (!fnName) continue;
      let params = {};
      try { params = JSON.parse(call.function?.arguments || '{}'); } catch { continue; }
      const op = toolCallToOp(fnName, params, maxPages);
      if (op) ops.push(op);
    }

    if (ops.length > 0) {
      console.log(`[Agent] Tool calling succeeded: ${ops.length} op(s) → ${ops.map(o => o.type).join(', ')}`);
      return ops;
    }
    return null;
  } catch (err) {
    console.warn('[Agent] Tool calling error:', err.message);
    return null;
  }
}

async function parseWithMistral(text, maxPages) {
  const apiKey = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;
  if (!apiKey) return null;

  const sys = `You are a precise PDF command parser. Read the user's instruction and return a JSON object listing every PDF operation to perform.

OUTPUT: Return ONLY raw JSON — no markdown fences, no explanation, no extra text.

SCHEMA:
{"operations": [ ...operation objects... ]}

OPERATION TYPES & PARAMS:

deletePages   – { "pages": [2,3], "deleteLastPage": false }
rotate        – { "angle": 90|180|270, "pages": [1], "rotateAll": false }
watermark     – { "text": "Monu Kumar", "color": "#ffff00", "opacity": 0.3, "diagonal": true }
pageNumbers   – { "startFrom": 1, "position": "bottom-center", "prefix": "", "suffix": "", "fontSize": 11, "color": "#444444" }
insertText    – { "text": "APPROVED", "targetPages": [], "allPages": true, "position": "top-center", "fontSize": 14, "color": "#000000", "opacity": 1, "bold": false }
addBlankPage  – { "position": 2 }
reorderPages  – { "order": [1,3,2,4] }
split         – { "ranges": [[1,3],[4,6]], "splitEvery": null }  OR  { "ranges": [], "splitEvery": 3 }
compress      – { "removeMetadata": false }
mergePdfs     – { "outputName": "merged" }

CONVERSION RULES:
- Ordinals → integers: 1st=1, 2nd=2, 3rd=3, 4th=4, 5th=5, 6th=6, 7th=7, 8th=8, 9th=9, 10th=10
- Word numbers: first=1, second=2, third=3, fourth=4, fifth=5
- Color names → hex: yellow=#ffff00, red=#ff0000, blue=#0000ff, green=#008000, black=#000000, white=#ffffff, gray=#808080, grey=#808080, orange=#ff8c00, pink=#ff69b4, purple=#800080, cyan=#00bcd4
- "watermark name -> X" or "watermark name: X" or "watermark named X" → watermark with text=X
- "in Nth page" for blank page → addBlankPage position=N
- "after page N" for blank page → addBlankPage position=N+1
- rotateAll=true when no specific pages mentioned for rotate
- deleteLastPage=true for "delete/remove last page" or "last page"

EXAMPLES:

Input: remove 2nd and 3rd page add blank page in 2nd page add watermark name -> Monu Kumar in yellow color
Output: {"operations":[{"type":"deletePages","label":"Delete pages 2, 3","params":{"pages":[2,3],"deleteLastPage":false}},{"type":"addBlankPage","label":"Add blank page at position 2","params":{"position":2}},{"type":"watermark","label":"Watermark: Monu Kumar","params":{"text":"Monu Kumar","color":"#ffff00","opacity":0.3,"diagonal":true}}]}

Input: rotate page 1 clockwise, add watermark CONFIDENTIAL in red
Output: {"operations":[{"type":"rotate","label":"Rotate page 1 by 90°","params":{"angle":90,"pages":[1],"rotateAll":false}},{"type":"watermark","label":"Watermark: CONFIDENTIAL","params":{"text":"CONFIDENTIAL","color":"#ff0000","opacity":0.25,"diagonal":true}}]}

Input: delete the last page and compress
Output: {"operations":[{"type":"deletePages","label":"Delete last page","params":{"pages":[],"deleteLastPage":true}},{"type":"compress","label":"Compress & optimize","params":{"removeMetadata":false}}]}

Input: split every 5 pages, add page numbers starting from 1 at bottom center
Output: {"operations":[{"type":"split","label":"Split every 5 pages","params":{"ranges":[],"splitEvery":5}},{"type":"pageNumbers","label":"Page numbers from 1","params":{"startFrom":1,"position":"bottom-center","prefix":"","suffix":"","fontSize":11,"color":"#444444"}}]}

Input: merge all pdfs then rotate all pages 180 degrees then watermark name: Draft
Output: {"operations":[{"type":"mergePdfs","label":"Merge all PDFs","params":{"outputName":"merged"}},{"type":"rotate","label":"Rotate all pages 180°","params":{"angle":180,"pages":[],"rotateAll":true}},{"type":"watermark","label":"Watermark: Draft","params":{"text":"Draft","color":"#ff0000","opacity":0.25,"diagonal":true}}]}

Input: remove pages 1, 3 and 7, rotate page 2 left, add page numbers, compress
Output: {"operations":[{"type":"deletePages","label":"Delete pages 1, 3, 7","params":{"pages":[1,3,7],"deleteLastPage":false}},{"type":"rotate","label":"Rotate page 2 by 270°","params":{"angle":270,"pages":[2],"rotateAll":false}},{"type":"pageNumbers","label":"Page numbers from 1","params":{"startFrom":1,"position":"bottom-center","prefix":"","suffix":"","fontSize":11,"color":"#444444"}},{"type":"compress","label":"Compress & optimize","params":{"removeMetadata":false}}]}

maxPages: ${maxPages}`;

  const attempt = async () => {
    const res = await axios.post('https://api.mistral.ai/v1/chat/completions', {
      model: 'mistral-small-latest',
      temperature: 0,
      messages: [
        { role: 'system', content: sys },
        { role: 'user',   content: text },
      ],
    }, { headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, timeout: 15000 });

    const content = res.data?.choices?.[0]?.message?.content || '';
    const s = content.indexOf('{'), e = content.lastIndexOf('}');
    if (s === -1 || e <= s) return null;
    const parsed = JSON.parse(content.slice(s, e + 1));
    if (!Array.isArray(parsed.operations)) return null;
    return normalizeOps(parsed.operations, maxPages);
  };

  try {
    const ops = await attempt();
    if (ops && ops.length > 0) return ops;
    // retry once on empty result (Mistral can return {} on very first call)
    return await attempt();
  } catch (err) {
    console.warn('Mistral parser error:', err.message);
    return null;
  }
}

async function parseCommandToOps(text, maxPages) {
  const safe = maxPages > 0 ? maxPages : 9999;

  // Layer 1: Mistral native tool calling (most reliable — structured output guaranteed)
  const agentOps = await parseWithMistralAgent(text, safe);
  if (agentOps && agentOps.length > 0) return agentOps;

  // Layer 2: Mistral JSON prompt fallback (handles edge cases if tool calling returns nothing)
  const jsonOps = await parseWithMistral(text, safe);
  if (jsonOps && jsonOps.length > 0) return jsonOps;

  // Layer 3: Local regex parser (works without API key or when AI is unavailable)
  console.log('[Parser] Falling back to local regex parser');
  return localParseCommand(text, safe);
}

// ─── Operation Appliers ───────────────────────────────────────────────────────

function applyDeletePages(doc, params) {
  const toDelete = [...(params.pages || [])];
  if (params.deleteLastPage && doc.getPageCount() > 0) toDelete.push(doc.getPageCount());
  const sorted = Array.from(new Set(toDelete.map(Number).filter(n => !isNaN(n) && n >= 1))).sort((a, b) => b - a);
  for (const n of sorted) {
    if (doc.getPageCount() <= 1) break;
    const i = n - 1;
    if (i >= 0 && i < doc.getPageCount()) doc.removePage(i);
  }
}

async function applyWatermark(doc, params) {
  const text = (typeof params === 'string' ? params : params.text) || 'CONFIDENTIAL';
  const opacity  = Math.min(1, Math.max(0, parseFloat(params.opacity ?? 0.25)));
  const diagonal = params.diagonal !== false;
  const { r, g, b } = hexToRgb(params.color || '#ff0000');
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const sz = params.fontSize
      ? Math.max(8, parseInt(params.fontSize, 10))
      : Math.max(20, Math.floor(Math.min(width, height) / 10));
    const tw = font.widthOfTextAtSize(text, sz);
    // center on page
    const cx = (width  - (diagonal ? tw * Math.cos(Math.PI * 30 / 180) : tw)) / 2;
    const cy = (height - sz) / 2;
    page.drawText(text, {
      x:      Math.max(0, cx),
      y:      Math.max(0, cy),
      size:   sz,
      font,
      color:  rgb(r, g, b),
      opacity,
      rotate: diagonal ? degrees(-30) : degrees(0),
    });
  }
}

async function applyPageNumbers(doc, params) {
  const startFrom = Math.max(1, (params && params.startFrom) || 1);
  const position  = params.position || 'bottom-center';
  const prefix    = params.prefix  || '';
  const suffix    = params.suffix  || '';
  const size      = Math.max(6, Math.min(72, parseInt(params.fontSize, 10) || 11));
  const { r, g, b } = hexToRgb(params.color || '#444444');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const mg   = 18;
  doc.getPages().forEach((page, i) => {
    const { width, height } = page.getSize();
    const label = `${prefix}${startFrom + i}${suffix}`;
    const tw    = font.widthOfTextAtSize(label, size);
    const coords = {
      'top-left':      { x: mg,                      y: height - mg - size },
      'top-center':    { x: (width - tw) / 2,         y: height - mg - size },
      'top-right':     { x: width  - mg - tw,         y: height - mg - size },
      'bottom-left':   { x: mg,                      y: mg },
      'bottom-center': { x: (width - tw) / 2,         y: mg },
      'bottom-right':  { x: width  - mg - tw,         y: mg },
    };
    const { x, y } = coords[position] || coords['bottom-center'];
    page.drawText(label, { x: Math.max(0, x), y: Math.max(0, y), size, font, color: rgb(r, g, b) });
  });
}

function applyRotation(doc, params) {
  if (!params) return;
  const { angle = 90, pages = [], rotateAll = false } = params;
  const count = doc.getPageCount();
  const indices = rotateAll
    ? Array.from({ length: count }, (_, i) => i)
    : pages.map(n => n - 1).filter(i => i >= 0 && i < count);
  for (const i of indices) {
    const page = doc.getPage(i);
    const cur = page.getRotation().angle || 0;
    page.setRotation(degrees((cur + angle) % 360));
  }
}

async function applyInsertText(doc, params) {
  const {
    text = '', targetPages = [], allPages = true,
    position = 'middle-center', fontSize = 14,
    color = '#000000', opacity = 1, bold = false,
  } = params;
  if (!text.trim()) return;
  const font = await doc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
  const c           = hexToRgb(color);
  const safeOpacity = Math.min(1, Math.max(0, parseFloat(opacity) || 1));
  const count   = doc.getPageCount();
  const indices = (allPages || !targetPages.length)
    ? Array.from({ length: count }, (_, i) => i)
    : targetPages.map(n => n - 1).filter(i => i >= 0 && i < count);
  for (const i of indices) {
    const page = doc.getPage(i);
    const { width, height } = page.getSize();
    const tw  = font.widthOfTextAtSize(text, fontSize);
    const { x, y } = getTextCoords(position, width, height, tw, fontSize);
    page.drawText(text, { x, y, size: fontSize, font, color: rgb(c.r, c.g, c.b), opacity: safeOpacity });
  }
}

async function applyAddBlankPage(doc, params) {
  const position = Math.max(1, parseInt(params.position, 10) || doc.getPageCount() + 1);
  const pages = doc.getPages();
  const { width, height } = pages[0] ? pages[0].getSize() : { width: 612, height: 792 };
  doc.insertPage(Math.min(position - 1, doc.getPageCount()), [width, height]);
}

async function applyReorderPages(doc, params) {
  const { order = [] } = params;
  if (!order.length) return doc;
  const count = doc.getPageCount();
  const valid = order.map(Number).filter(n => !isNaN(n) && n >= 1 && n <= count);
  if (!valid.length) return doc;
  const newDoc = await PDFDocument.create();
  const included = new Set(valid.map(n => n - 1));
  const first = await newDoc.copyPages(doc, valid.map(n => n - 1));
  first.forEach(p => newDoc.addPage(p));
  const remaining = [];
  for (let i = 0; i < count; i++) { if (!included.has(i)) remaining.push(i); }
  if (remaining.length) { const rest = await newDoc.copyPages(doc, remaining); rest.forEach(p => newDoc.addPage(p)); }
  return newDoc;
}

async function applySplit(doc, params) {
  let ranges = [...(params.ranges || [])];
  const pageCount = doc.getPageCount();
  if (!ranges.length && params.splitEvery && params.splitEvery > 0) {
    for (let s = 1; s <= pageCount; s += params.splitEvery) ranges.push([s, Math.min(pageCount, s + params.splitEvery - 1)]);
  }
  const segments = [];
  for (const [start, end] of ranges) {
    const indices = [];
    for (let p = start; p <= end; p++) { const i = p - 1; if (i >= 0 && i < doc.getPageCount()) indices.push(i); }
    if (!indices.length) continue;
    const seg = await PDFDocument.create();
    const copied = await seg.copyPages(doc, indices);
    copied.forEach(p => seg.addPage(p));
    segments.push({ start, end, bytes: Buffer.from(await seg.save()) });
  }
  return segments;
}

async function applyCompress(doc, params) {
  // Remove metadata if requested
  if (params && params.removeMetadata) {
    try {
      doc.setTitle(''); doc.setAuthor('');
      doc.setSubject(''); doc.setKeywords([]);
      doc.setProducer('PDFKro'); doc.setCreator('PDFKro');
    } catch { /* non-critical */ }
  }
  // Flag doc so route saves with object streams (better compression)
  doc._useObjectStreams = true;
}

async function executeOps(doc, operations) {
  let current = doc;
  let splitParams = null;
  let mergeParams = null;
  for (const op of operations) {
    if (!op || !op.type) continue;
    switch (op.type) {
      case 'deletePages':  applyDeletePages(current, op.params || {}); break;
      case 'rotate':       applyRotation(current, op.params || {}); break;
      case 'watermark':    await applyWatermark(current, op.params || {}); break;
      case 'pageNumbers':  await applyPageNumbers(current, op.params || {}); break;
      case 'insertText':   await applyInsertText(current, op.params || {}); break;
      case 'addBlankPage': await applyAddBlankPage(current, op.params || {}); break;
      case 'reorderPages': current = await applyReorderPages(current, op.params || {}) || current; break;
      case 'compress':     await applyCompress(current, op.params || {}); break;
      case 'mergePdfs':    mergeParams = op.params; break;
      case 'split':        splitParams = op.params; break;
    }
  }
  return { doc: current, splitParams, mergeParams };
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// POST /ai-parse-command — parse natural language command → structured operations
router.post('/ai-parse-command', async (req, res) => {
  const text = (req.body.command || '').trim();
  const pageCount = parseInt(req.body.pageCount, 10) || 0;
  if (!text) return res.status(400).json({ error: 'Command is required.' });
  try {
    const operations = await parseCommandToOps(text, pageCount);
    const engine = (process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY) ? 'mistral' : 'local';
    return res.json({
      operations,
      summary: `${operations.length} operation${operations.length !== 1 ? 's' : ''} detected`,
      parsed: true,
      engine,
    });
  } catch (err) {
    console.error('Parse error:', err);
    return res.status(500).json({ error: 'Failed to parse command.' });
  }
});

// POST /ai-pdf-edit — upload PDFs + apply operations (accepts pre-parsed ops JSON or raw command)
router.post('/ai-pdf-edit', upload.array('pdfs', 20), async (req, res) => {
  try {
    const files = req.files || [];
    const command = (req.body.command || '').trim();
    const operationsRaw = (req.body.operations || '').trim();

    if (!files.length) return res.status(400).send('Please upload at least one PDF file.');
    if (!command && !operationsRaw) return res.status(400).send('Please provide a command or operations.');

    const outputFiles = [];

    // ── Detect merge operation upfront ──────────────────────────────
    let opsPreCheck = [];
    if (operationsRaw) {
      try { opsPreCheck = JSON.parse(operationsRaw); } catch { /* ignored */ }
      if (!Array.isArray(opsPreCheck)) opsPreCheck = [];
    }
    const mergeOpEntry = opsPreCheck.find(op => op && op.type === 'mergePdfs');

    if (mergeOpEntry && files.length > 1) {
      // Merge all uploaded PDFs into one document, then apply remaining ops
      const mergedDoc = await PDFDocument.create();
      for (const file of files) {
        const src = await PDFDocument.load(file.buffer);
        const indices = Array.from({ length: src.getPageCount() }, (_, i) => i);
        const copied = await mergedDoc.copyPages(src, indices);
        copied.forEach(p => mergedDoc.addPage(p));
      }
      const totalPages = mergedDoc.getPageCount();
      const outBaseName = (mergeOpEntry.params?.outputName || 'merged').replace(/\.pdf$/i, '');
      const remainingRaw = opsPreCheck.filter(op => op && op.type !== 'mergePdfs');
      const remainingOps = normalizeOps(remainingRaw, totalPages);
      const { doc: mergedResult, splitParams } = await executeOps(mergedDoc, remainingOps);
      if (splitParams) {
        const segs = await applySplit(mergedResult, splitParams);
        segs.forEach(seg => outputFiles.push({ name: `${outBaseName}-p${seg.start}-${seg.end}.pdf`, data: seg.bytes }));
      } else {
        outputFiles.push({ name: `${outBaseName}-merged.pdf`, data: Buffer.from(await mergedResult.save({ useObjectStreams: true })) });
      }
    } else {

    for (const file of files) {
      const pdfDoc = await PDFDocument.load(file.buffer);
      const pageCount = pdfDoc.getPageCount();

      let operations;
      if (operationsRaw) {
        try {
          const parsed = JSON.parse(operationsRaw);
          operations = normalizeOps(Array.isArray(parsed) ? parsed : [], pageCount);
        } catch {
          operations = await parseCommandToOps(command, pageCount);
        }
      } else {
        operations = await parseCommandToOps(command, pageCount);
      }

      const { doc, splitParams } = await executeOps(pdfDoc, operations);
      const baseName = (file.originalname || 'document.pdf').replace(/\.pdf$/i, '');
      const saveOpts = { useObjectStreams: true };

      if (splitParams) {
        const segs = await applySplit(doc, splitParams);
        if (segs.length) {
          segs.forEach(seg => outputFiles.push({ name: `${baseName}-p${seg.start}-${seg.end}.pdf`, data: seg.bytes }));
          continue;
        }
      }

      outputFiles.push({ name: `${baseName}-edited.pdf`, data: Buffer.from(await doc.save(saveOpts)) });
    }

    } // end merge / per-file branch

    if (!outputFiles.length) return res.status(400).send('No output files generated.');

    if (outputFiles.length === 1) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${outputFiles[0].name}"`);
      return res.send(outputFiles[0].data);
    }

    const zip = new JSZip();
    outputFiles.forEach(f => zip.file(f.name, f.data));
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ai-edited-pdfs.zip"');
    return res.send(buf);
  } catch (err) {
    console.error('AI edit error:', err);
    return res.status(500).send('Unable to process AI PDF command.');
  }
});

module.exports = router;
