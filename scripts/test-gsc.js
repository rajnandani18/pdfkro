require('dotenv').config();
const { pingGoogleIndex } = require('../utils/gsc-ping');

(async () => {
  console.log('Testing Google Search Console Indexing API ping...');
  
  if (!process.env.GSC_SERVICE_ACCOUNT_JSON) {
    console.error('\n[ERROR] GSC_SERVICE_ACCOUNT_JSON is not configured in your .env file!');
    console.log('\nTo resolve this:');
    console.log('1. Go to Google Cloud Console and create a Service Account.');
    console.log('2. Download the Service Account credentials key file in JSON format.');
    console.log('3. Open your Google Search Console dashboard, go to Settings -> Users & Permissions, and add the Service Account email address as an Owner.');
    console.log('4. Copy the entire contents of the JSON file and assign it to GSC_SERVICE_ACCOUNT_JSON in your .env file:');
    console.log("   GSC_SERVICE_ACCOUNT_JSON='{\"type\": \"service_account\", ...}'");
    process.exit(1);
  }

  const testUrl = 'https://pdfkro.com/blog/ipl-win-prediction-using-ai';
  console.log(`\nSending indexing request for: ${testUrl}`);
  
  try {
    const result = await pingGoogleIndex(testUrl);
    if (result) {
      console.log('\n[SUCCESS] Google Search Console accepted the indexing ping!');
      console.log('Result data:', JSON.stringify(result, null, 2));
    } else {
      console.log('\n[FAILURE] Indexing API call failed. Verify logs above.');
    }
  } catch (err) {
    console.error('\n[ERROR] Executing script:', err.message);
  }
})();
