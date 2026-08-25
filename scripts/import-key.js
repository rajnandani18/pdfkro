const fs = require('fs');
const path = require('path');

const keyFilePath = process.argv[2];

if (!keyFilePath) {
  console.error('\n[ERROR] Please provide the path to your downloaded JSON key file.');
  console.log('\nUsage:');
  console.log('  node scripts/import-key.js <path-to-your-downloaded-key.json>');
  console.log('\nExample:');
  console.log('  node scripts/import-key.js "C:/Users/monu5/Downloads/client-117d1-xxxx.json"\n');
  process.exit(1);
}

try {
  const absolutePath = path.resolve(keyFilePath);
  if (!fs.existsSync(absolutePath)) {
    console.error(`\n[ERROR] File not found at path: ${absolutePath}\n`);
    process.exit(1);
  }

  const fileContent = fs.readFileSync(absolutePath, 'utf8');
  const credentials = JSON.parse(fileContent);

  if (!credentials.client_email || !credentials.private_key) {
    console.error('\n[ERROR] Invalid credentials format. Make sure it is a Google Cloud service account JSON file.\n');
    process.exit(1);
  }

  // Minify the JSON structure
  const minifiedJson = JSON.stringify(credentials);

  // Read the existing .env file
  const envPath = path.join(__dirname, '..', '.env');
  let envContent = '';
  if (fs.existsSync(envPath)) {
    envContent = fs.readFileSync(envPath, 'utf8');
  }

  // Check if GSC_SERVICE_ACCOUNT_JSON already exists in .env
  const regex = /^GSC_SERVICE_ACCOUNT_JSON=.*$/m;
  const newEnvLine = `GSC_SERVICE_ACCOUNT_JSON='${minifiedJson}'`;

  if (regex.test(envContent)) {
    // Replace the existing line
    envContent = envContent.replace(regex, newEnvLine);
  } else {
    // Append to the end of the file
    envContent = envContent.trim() + `\n${newEnvLine}\n`;
  }

  fs.writeFileSync(envPath, envContent, 'utf8');

  console.log('\n=== SUCCESS ===');
  console.log('The new Google Search Console credentials have been successfully formatted and written to your .env file!');
  console.log('Service Account Email:', credentials.client_email);
  console.log('\nNext steps:');
  console.log('1. Add this email address as an Owner in your Google Search Console under Settings -> Users & Permissions.');
  console.log('2. Run "node scripts/test-gsc.js" to test the connection.\n');

} catch (err) {
  console.error('\n[ERROR] Failed to import key:', err.message, '\n');
}
