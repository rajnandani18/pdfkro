const fs = require('fs');
const path = require('path');

const SUPPORTED_LANGUAGES = ['en', 'hi', 'te', 'ta', 'bn', 'mr', 'es', 'fr', 'pt', 'de', 'ar'];

function i18nMiddleware(req, res, next) {
  const urlPath = req.path;
  const parts = urlPath.split('/').filter(Boolean);
  let lang = 'en';
  
  if (parts.length > 0 && SUPPORTED_LANGUAGES.includes(parts[0])) {
    lang = parts[0];
    
    // Reconstruct rewritten URL path
    const remainingParts = parts.slice(1);
    const newPath = '/' + remainingParts.join('/');
    
    // Preserve query parameters if any
    const queryIndex = req.url.indexOf('?');
    const queryString = queryIndex !== -1 ? req.url.slice(queryIndex) : '';
    
    req.url = newPath + queryString;
  }
  
  req.language = lang;
  res.locals.currentLang = lang;
  res.locals.supportedLanguages = SUPPORTED_LANGUAGES;
  res.locals.pathWithoutLang = req.url.split('?')[0]; // path without lang prefix or query

  // Load language JSON dictionary
  const dictPath = path.join(__dirname, '..', 'locales', `${lang}.json`);
  let translations = {};
  
  try {
    if (fs.existsSync(dictPath)) {
      translations = JSON.parse(fs.readFileSync(dictPath, 'utf8'));
    }
  } catch (err) {
    console.error(`[i18n] Error reading locale dictionary for '${lang}':`, err.message);
  }
  
  // Expose translation helper
  res.locals.t = (key, defaultText = '') => {
    const keys = key.split('.');
    let val = translations;
    for (const k of keys) {
      if (val && val[k] !== undefined) {
        val = val[k];
      } else {
        return defaultText || key;
      }
    }
    return val;
  };
  
  // Expose URL prefixing helper
  res.locals.url = (targetPath) => {
    const cleanPath = targetPath.replace(/^\//, '');
    if (lang === 'en') {
      return `/${cleanPath}`;
    }
    return `/${lang}/${cleanPath}`;
  };
  
  next();
}

module.exports = i18nMiddleware;
