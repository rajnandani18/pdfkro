const axios = require('axios');

const BASE = 'http://localhost:8080';

async function testUrl(path, expectedStatus, expectedRedirect = null) {
  try {
    const url = `${BASE}${path}`;
    console.log(`Testing: ${url}`);
    
    // axios won't follow redirects if we disable it
    const res = await axios.get(url, {
      maxRedirects: 0,
      validateStatus: () => true
    });
    
    console.log(`  -> Status: ${res.status}`);
    if (res.status === 301 || res.status === 302) {
      console.log(`  -> Redirect Target: ${res.headers.location}`);
    }
    
    if (res.status !== expectedStatus) {
      throw new Error(`Expected status ${expectedStatus}, but got ${res.status}`);
    }
    
    if (expectedRedirect && res.headers.location !== expectedRedirect) {
      throw new Error(`Expected redirect target ${expectedRedirect}, but got ${res.headers.location}`);
    }
    
    console.log(`  -> PASS`);
  } catch (err) {
    console.error(`  -> FAIL:`, err.message);
    process.exit(1);
  }
}

(async () => {
  console.log('=== Verifying Redirects and Canonical Routes ===\n');
  
  // Test canonical 200 pages
  await testUrl('/compress-pdf', 200);
  await testUrl('/pdf-to-ppt', 200);
  await testUrl('/pdf-to-excel', 200);
  await testUrl('/add-page-number', 200);
  await testUrl('/blog', 200);
  
  // Test 301 Redirects
  await testUrl('/compress', 301, '/compress-pdf');
  await testUrl('/pdftoppt', 301, '/pdf-to-ppt');
  await testUrl('/pdftoexcel', 301, '/pdf-to-excel');
  await testUrl('/add-page-numbers', 301, '/add-page-number');
  
  console.log('\n=== Verification Successful! All redirects and status codes match exactly. ===');
  process.exit(0);
})();
