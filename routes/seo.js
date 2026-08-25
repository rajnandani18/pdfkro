const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();

function getBaseUrl(req) {
  if (process.env.BASE_URL) {
    return process.env.BASE_URL.replace(/\/$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
}

const DATA_DIR   = path.join(__dirname, '..', 'data');
const BLOGS_FILE = path.join(DATA_DIR, 'blogs.json');

function loadBlogs() {
  try { return JSON.parse(fs.readFileSync(BLOGS_FILE, 'utf8')); } catch { return []; }
}

const sitePaths = [
  { path: '/',                    priority: '1.0',  changefreq: 'daily',   lastmod: '2026-05-26' },
  { path: '/ai-edit',             priority: '0.97', changefreq: 'weekly',  lastmod: '2026-05-26' },
  { path: '/ai-rag',              priority: '0.97', changefreq: 'weekly',  lastmod: '2026-05-26' },
  { path: '/ai-pdf-tools',        priority: '0.95', changefreq: 'weekly',  lastmod: '2026-05-20' },
  { path: '/pdf-converter-online',priority: '0.93', changefreq: 'weekly',  lastmod: '2026-05-20' },
  { path: '/free-pdf-editor',     priority: '0.93', changefreq: 'weekly',  lastmod: '2026-05-20' },
  { path: '/blog',                priority: '0.90', changefreq: 'daily',   lastmod: '2026-05-26' },
  { path: '/merge-pdf',           priority: '0.85', changefreq: 'weekly',  lastmod: '2026-05-15' },
  { path: '/splitpdf',            priority: '0.85', changefreq: 'weekly',  lastmod: '2026-05-15' },
  { path: '/pdfeditor',           priority: '0.85', changefreq: 'weekly',  lastmod: '2026-05-15' },
  { path: '/compress-pdf',        priority: '0.85', changefreq: 'weekly',  lastmod: '2026-05-15' },
  { path: '/pdf-to-word',         priority: '0.82', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/pdf-to-jpg',          priority: '0.82', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/pdf-to-png',          priority: '0.80', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/pdf-to-tiff',         priority: '0.78', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/pdf-to-json',         priority: '0.78', changefreq: 'monthly', lastmod: '2026-05-26' },
  { path: '/pdf-to-txt',          priority: '0.78', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/pdf-to-ppt',          priority: '0.78', changefreq: 'monthly', lastmod: '2026-05-28' },
  { path: '/pdf-to-excel',        priority: '0.78', changefreq: 'monthly', lastmod: '2026-05-28' },
  { path: '/add-page-number',     priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/word-to-pdf',         priority: '0.80', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/delete',              priority: '0.75', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/rotate-pdf',          priority: '0.75', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/watermark-pdf',       priority: '0.75', changefreq: 'monthly', lastmod: '2026-05-10' },
  { path: '/about',               priority: '0.60', changefreq: 'monthly', lastmod: '2026-05-20' },
  { path: '/contact',             priority: '0.55', changefreq: 'monthly', lastmod: '2026-05-20' },
  { path: '/privacy-policy',      priority: '0.40', changefreq: 'yearly',  lastmod: '2026-05-01' },
  { path: '/word-counter',        priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/character-counter',   priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/fancy-text',          priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/case-converter',      priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/remove-duplicates',   priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/text-sorter',         priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/random-text',         priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/lorem-ipsum',         priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/password-generator',  priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/password-strength',   priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/slug-generator',      priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/json-formatter',      priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/json-validator',      priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/html-beautifier',     priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/css-minifier',        priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/js-minifier',         priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/base64',              priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/url-encode',          priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/regex-tester',        priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/timestamp',           priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/markdown',            priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/meta-tags',           priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/robots-txt',          priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/sitemap',             priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/keyword-density',     priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/og-preview',          priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/serp-preview',        priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/youtube-tags',        priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/hashtags',            priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/ai-captions',         priority: '0.80', changefreq: 'weekly',  lastmod: '2026-05-28' },
  { path: '/lld-design',          priority: '0.90', changefreq: 'weekly',  lastmod: '2026-06-26' },
  { path: '/eraser',              priority: '0.90', changefreq: 'weekly',  lastmod: '2026-07-12' },
];

router.get('/ai-pdf-tools', (req, res) => res.render('pillar-ai-pdf'));
router.get('/pdf-converter-online', (req, res) => res.render('pillar-pdf-converter'));
router.get('/free-pdf-editor', (req, res) => res.render('pillar-pdf-editor'));

const SUPPORTED_LANGUAGES = ['en', 'hi', 'te', 'ta', 'bn', 'mr', 'es', 'fr', 'pt', 'de', 'ar'];

function getHreflangs(baseUrl, pagePath) {
  const cleanPath = pagePath === '/' ? '' : pagePath;
  const links = [];
  // x-default pointing to English version
  links.push(`<xhtml:link rel="alternate" hreflang="x-default" href="${baseUrl}${cleanPath}" />`);
  for (const lang of SUPPORTED_LANGUAGES) {
    const url = lang === 'en' ? `${baseUrl}${cleanPath}` : `${baseUrl}/${lang}${cleanPath}`;
    links.push(`<xhtml:link rel="alternate" hreflang="${lang}" href="${url}" />`);
  }
  return links.join('');
}

router.get('/sitemap.xml', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const blogs = loadBlogs();

  const staticUrls = sitePaths.flatMap((entry) => {
    return SUPPORTED_LANGUAGES.map((lang) => {
      const cleanPath = entry.path === '/' ? '' : entry.path;
      const locUrl = lang === 'en' ? `${baseUrl}${cleanPath}` : `${baseUrl}/${lang}${cleanPath}`;
      const hreflangs = getHreflangs(baseUrl, entry.path);
      return [
        '<url>',
        `<loc>${locUrl || (baseUrl + '/')}</loc>`,
        `<lastmod>${entry.lastmod}T00:00:00Z</lastmod>`,
        `<changefreq>${entry.changefreq}</changefreq>`,
        `<priority>${entry.priority}</priority>`,
        hreflangs,
        '</url>',
      ].join('');
    });
  });

  const blogUrls = blogs.flatMap((blog) => {
    const updated = blog.publishedAt ? new Date(blog.publishedAt).toISOString() : '2026-05-26T00:00:00Z';
    const blogPath = `/blog/${blog.slug}`;
    return SUPPORTED_LANGUAGES.map((lang) => {
      const locUrl = lang === 'en' ? `${baseUrl}${blogPath}` : `${baseUrl}/${lang}${blogPath}`;
      const hreflangs = getHreflangs(baseUrl, blogPath);
      return [
        '<url>',
        `<loc>${locUrl}</loc>`,
        `<lastmod>${updated}</lastmod>`,
        `<changefreq>monthly</changefreq>`,
        `<priority>0.70</priority>`,
        hreflangs,
        '</url>',
      ].join('');
    });
  });

  const allUrls = [...staticUrls, ...blogUrls].join('');
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    allUrls,
    '</urlset>',
  ].join('');

  res.setHeader('Content-Type', 'application/xml');
  res.send(xml);
});

router.get('/robots.txt', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const robots = [
    'User-agent: *',
    'Allow: /',
    'Disallow:',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
  ].join('\n');

  res.setHeader('Content-Type', 'text/plain');
  res.send(robots);
});

router.get('/llms.txt', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const content = [
    '# PDFKro (pdfkro.com)',
    '',
    '- Primary Product: AI PDF Editing and AI PDF Reading/Chatbot.',
    '- AI PDF Editor Route: /ai-edit — edit PDF with natural language commands (remove pages, rotate, watermark, split).',
    '- AI PDF Reader Route: /ai-rag — chat with any PDF using RAG; AI answers only from the uploaded document.',
    '',
    '## Supported AI operations',
    '- remove/delete pages (including remove last page)',
    '- rotate pages (clockwise, left, 90/180/270)',
    '- add watermark text',
    '- add page numbers',
    '- split by ranges',
    '- split every N pages',
    '',
    '## Tools',
    `${baseUrl}/merge-pdf`,
    `${baseUrl}/splitpdf`,
    `${baseUrl}/pdfeditor`,
    `${baseUrl}/delete`,
    `${baseUrl}/rotate-pdf`,
    `${baseUrl}/watermark-pdf`,
    `${baseUrl}/add-page-number`,
    `${baseUrl}/pdf-to-word`,
    `${baseUrl}/pdf-to-jpg`,
    `${baseUrl}/pdf-to-png`,
    `${baseUrl}/pdf-to-tiff`,
    `${baseUrl}/pdf-to-json`,
    `${baseUrl}/pdf-to-txt`,
    `${baseUrl}/pdftoppt`,
    `${baseUrl}/pdftoexcel`,
    `${baseUrl}/word-to-pdf`,
  ].join('\n');

  res.setHeader('Content-Type', 'text/plain');
  res.send(content);
});

module.exports = router;
