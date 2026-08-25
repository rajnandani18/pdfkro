require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pingGoogleIndex } = require('../utils/gsc-ping');

// List of static paths from routes/seo.js
const staticPaths = [
  '/',
  '/ai-edit',
  '/ai-rag',
  '/ai-pdf-tools',
  '/pdf-converter-online',
  '/free-pdf-editor',
  '/blog',
  '/merge-pdf',
  '/splitpdf',
  '/pdfeditor',
  '/compress-pdf',
  '/pdf-to-word',
  '/pdf-to-jpg',
  '/pdf-to-png',
  '/pdf-to-tiff',
  '/pdf-to-json',
  '/pdf-to-txt',
  '/pdf-to-ppt',
  '/pdf-to-excel',
  '/add-page-number',
  '/word-to-pdf',
  '/delete',
  '/rotate-pdf',
  '/watermark-pdf',
  '/about',
  '/contact',
  '/privacy-policy',
  '/word-counter',
  '/character-counter',
  '/fancy-text',
  '/case-converter',
  '/remove-duplicates',
  '/text-sorter',
  '/random-text',
  '/lorem-ipsum',
  '/password-generator',
  '/password-strength',
  '/slug-generator',
  '/json-formatter',
  '/json-validator',
  '/html-beautifier',
  '/css-minifier',
  '/js-minifier',
  '/base64',
  '/url-encode',
  '/regex-tester',
  '/timestamp',
  '/markdown',
  '/meta-tags',
  '/robots-txt',
  '/sitemap',
  '/keyword-density',
  '/og-preview',
  '/serp-preview',
  '/youtube-tags',
  '/hashtags',
  '/ai-captions',
  '/lld-design',
  '/eraser'
];

function loadBlogs() {
  const blogsFile = path.join(__dirname, '..', 'data', 'blogs.json');
  try {
    return JSON.parse(fs.readFileSync(blogsFile, 'utf8'));
  } catch (err) {
    console.warn('Could not load blogs.json, skipping blog URLs.');
    return [];
  }
}

(async () => {
  console.log('=== Google Search Console Index All Pages ===');
  
  if (!process.env.GSC_SERVICE_ACCOUNT_JSON) {
    console.error('\n[ERROR] GSC_SERVICE_ACCOUNT_JSON is not configured in your .env file!');
    console.log('\nTo resolve this and submit all pages:');
    console.log('1. Go to Google Cloud Console and create a Service Account.');
    console.log('2. Download the Service Account credentials key file in JSON format.');
    console.log('3. Open your Google Search Console dashboard, go to Settings -> Users & Permissions, and add the Service Account email address as an Owner.');
    console.log('4. Copy the entire contents of the JSON file and assign it to GSC_SERVICE_ACCOUNT_JSON in your .env file:');
    console.log("   GSC_SERVICE_ACCOUNT_JSON='{\"type\": \"service_account\", ...}'");
    process.exit(1);
  }

  const baseUrl = (process.env.BASE_URL || 'https://pdfkro.com').replace(/\/$/, '');
  const SUPPORTED_LANGUAGES = ['en', 'hi', 'te', 'ta', 'bn', 'mr', 'es', 'fr', 'pt', 'de', 'ar'];
  const urlsToPing = [];

  // Add static paths
  for (const p of staticPaths) {
    const cleanPath = p === '/' ? '' : p;
    for (const lang of SUPPORTED_LANGUAGES) {
      if (lang === 'en') {
        urlsToPing.push(`${baseUrl}${cleanPath || '/'}`);
      } else {
        urlsToPing.push(`${baseUrl}/${lang}${cleanPath}`);
      }
    }
  }

  // Add blog paths
  const blogs = loadBlogs();
  for (const blog of blogs) {
    if (blog.slug) {
      const blogPath = `/blog/${blog.slug}`;
      for (const lang of SUPPORTED_LANGUAGES) {
        if (lang === 'en') {
          urlsToPing.push(`${baseUrl}${blogPath}`);
        } else {
          urlsToPing.push(`${baseUrl}/${lang}${blogPath}`);
        }
      }
    }
  }

  console.log(`Found ${urlsToPing.length} URLs to index.`);
  console.log('Starting indexing submissions (with a small delay between requests to avoid rate limits)...\n');

  let successCount = 0;
  let failureCount = 0;

  for (let i = 0; i < urlsToPing.length; i++) {
    const url = urlsToPing[i];
    console.log(`[${i + 1}/${urlsToPing.length}] Pinging GSC for: ${url}`);
    try {
      const result = await pingGoogleIndex(url);
      if (result) {
        successCount++;
        console.log(`-> SUCCESS`);
      } else {
        failureCount++;
        console.log(`-> FAILED (Check warnings/logs above)`);
      }
    } catch (err) {
      failureCount++;
      console.error(`-> ERROR:`, err.message);
    }
    // Delay 1 second between requests
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.log('\n=== Indexing Run Completed ===');
  console.log(`Total URLs processed: ${urlsToPing.length}`);
  console.log(`Successful pings: ${successCount}`);
  console.log(`Failed pings: ${failureCount}`);
  console.log('\nNote: It may take anywhere from a few hours to a few days for Google Search Console to reflect the indexing status for newly submitted URLs.');
})();
