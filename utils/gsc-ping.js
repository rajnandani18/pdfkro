const { JWT } = require('google-auth-library');
const axios = require('axios');

/**
 * Sends a notification to the Google Search Console Indexing API
 * to update/index the specified URL.
 * 
 * @param {string} url - The URL to be indexed.
 */
async function pingGoogleIndex(url) {
  try {
    const serviceAccountJson = process.env.GSC_SERVICE_ACCOUNT_JSON;
    if (!serviceAccountJson) {
      console.warn("GSC_SERVICE_ACCOUNT_JSON is not defined in .env. Skipping Google Indexing API ping.");
      return;
    }

    let credentials;
    try {
      credentials = JSON.parse(serviceAccountJson);
    } catch (parseErr) {
      console.error("GSC_SERVICE_ACCOUNT_JSON in .env is not a valid JSON string. Skipping ping.");
      return;
    }

    if (!credentials.client_email || !credentials.private_key) {
      console.error("GSC credentials require client_email and private_key. Skipping ping.");
      return;
    }

    const client = new JWT({
      email: credentials.client_email,
      key: credentials.private_key.split('\\n').join('\n'),
      scopes: ['https://www.googleapis.com/auth/indexing'],
    });

    const requestHeaders = await client.getRequestHeaders();
    const authHeader = typeof requestHeaders.get === 'function'
      ? requestHeaders.get('authorization')
      : (requestHeaders.authorization || requestHeaders.Authorization);

    const response = await axios.post(
      'https://indexing.googleapis.com/v3/urlNotifications:publish',
      {
        url: url,
        type: 'URL_UPDATED',
      },
      {
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json',
        },
      }
    );

    console.log(`Google Indexing API success for ${url}: status ${response.status}`);
    return response.data;
  } catch (error) {
    const errorDetails = error.response ? JSON.stringify(error.response.data) : error.message;
    console.error(`Google Indexing API failure for ${url}:`, errorDetails);
  }
}

module.exports = { pingGoogleIndex };
