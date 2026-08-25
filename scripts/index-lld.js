require('dotenv').config();
const { pingGoogleIndex } = require('../utils/gsc-ping');

const SUPPORTED_LANGUAGES = ['en', 'hi', 'te', 'ta', 'bn', 'mr', 'es', 'fr', 'pt', 'de', 'ar'];
const baseUrl = (process.env.BASE_URL || 'https://pdfkro.com').replace(/\/$/, '');

(async () => {
  console.log('=== Google Search Console Indexing LLD-Design Alternates ===');
  
  const urlsToPing = [];
  for (const lang of SUPPORTED_LANGUAGES) {
    if (lang === 'en') {
      urlsToPing.push(`${baseUrl}/lld-design`);
    } else {
      urlsToPing.push(`${baseUrl}/${lang}/lld-design`);
    }
  }

  console.log(`Submitting ${urlsToPing.length} language targets to Google Indexing API...`);
  
  let successCount = 0;
  let failureCount = 0;

  for (let i = 0; i < urlsToPing.length; i++) {
    const url = urlsToPing[i];
    console.log(`[${i + 1}/${urlsToPing.length}] Pinging GSC: ${url}`);
    try {
      const result = await pingGoogleIndex(url);
      if (result) {
        successCount++;
        console.log(`-> SUCCESS`);
      } else {
        failureCount++;
        console.log(`-> FAILED (Check service account or environment settings)`);
      }
    } catch (err) {
      failureCount++;
      console.error(`-> ERROR:`, err.message);
    }
    // Delay 1 second between requests
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  console.log('\n=== LLD-Design GSC Indexing Submission Completed ===');
  console.log(`Total URLs processed: ${urlsToPing.length}`);
  console.log(`Successful pings: ${successCount}`);
  console.log(`Failed pings: ${failureCount}`);
})();
