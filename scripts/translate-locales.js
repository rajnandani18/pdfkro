require('dotenv').config();
const fs = require('fs');
const path = require('path');
const axios = require('axios');

const SUPPORTED_LANGUAGES = ['hi', 'te', 'ta', 'bn', 'mr', 'es', 'fr', 'pt', 'de', 'ar'];

const langNames = {
  hi: 'Hindi',
  te: 'Telugu',
  ta: 'Tamil',
  bn: 'Bengali',
  mr: 'Marathi',
  es: 'Spanish',
  fr: 'French',
  pt: 'Portuguese',
  de: 'German',
  ar: 'Arabic'
};

const apiKey = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;

if (!apiKey) {
  console.error('[ERROR] MISTRAL_AI or MISTRAL_API_KEY is not configured in .env file!');
  process.exit(1);
}

const enPath = path.join(__dirname, '..', 'locales', 'en.json');
if (!fs.existsSync(enPath)) {
  console.error('[ERROR] en.json not found!');
  process.exit(1);
}

const enData = JSON.parse(fs.readFileSync(enPath, 'utf8'));

async function translateLang(langCode) {
  const targetName = langNames[langCode];
  console.log(`[i18n-Translate] Translating into ${targetName} (${langCode})...`);
  
  const prompt = `You are a professional localization engineer and translator.
Translate the following JSON object containing UI text strings from English into ${targetName}.

Strict rules:
1. Retain all key names exactly as they are. Translate ONLY the string values.
2. Maintain the exact same nested JSON structure.
3. Keep product names like "PDFKro", "PDF" unchanged.
4. Output ONLY the raw valid JSON. Do not include markdown code fences (like \`\`\`json) or any pre/post text.

JSON to translate:
${JSON.stringify(enData, null, 2)}`;

  try {
    const res = await axios.post('https://api.mistral.ai/v1/chat/completions', {
      model: 'mistral-small-latest',
      temperature: 0.1, // low temperature for precise translations
      messages: [{ role: 'user', content: prompt }]
    }, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 60000
    });

    const content = res.data?.choices?.[0]?.message?.content || '';
    const start = content.indexOf('{');
    const end = content.lastIndexOf('}');
    
    if (start === -1 || end === -1) {
      throw new Error('Mistral response did not contain a JSON object');
    }
    
    const translatedJson = JSON.parse(content.slice(start, end + 1));
    const outPath = path.join(__dirname, '..', 'locales', `${langCode}.json`);
    
    fs.writeFileSync(outPath, JSON.stringify(translatedJson, null, 2), 'utf8');
    console.log(`[i18n-Translate] Success: Saved locales/${langCode}.json`);
  } catch (err) {
    console.error(`[i18n-Translate] Failed for ${langCode}:`, err.message);
    throw err;
  }
}

(async () => {
  console.log('=== Starting Multilingual Localization Generator ===');
  for (const lang of SUPPORTED_LANGUAGES) {
    try {
      await translateLang(lang);
      // rate limit delay
      await new Promise(resolve => setTimeout(resolve, 8000));
    } catch (err) {
      console.error(`Continuing to next language after error on ${lang}...`);
    }
  }
  console.log('\n=== Localization Generation Completed! ===');
})();
