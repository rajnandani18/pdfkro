/**
 * PDFKro — Reddit Post Generator & Scheduler
 * ============================================
 * Generates genuinely helpful AI-PDF posts for Reddit using Mistral AI,
 * then optionally auto-posts them via the Reddit API (snoowrap).
 *
 * ⚠️  REDDIT RULES — READ BEFORE USING AUTO-POST:
 *   - Reddit bans accounts for spam / pure self-promotion.
 *   - Each subreddit has its own rules — check them first.
 *   - Only post to subreddits where the content is genuinely helpful.
 *   - Maximum 1 post per subreddit per day (this script enforces it).
 *   - Use an account that has organic activity, not a brand-new bot account.
 *   - The script discloses the site naturally within helpful content.
 *
 * SETUP:
 *   1. npm install snoowrap  (only needed for auto-post mode)
 *   2. Create a Reddit "script" app at https://www.reddit.com/prefs/apps
 *   3. Add credentials to your .env file (see below)
 *   4. Run: node scripts/reddit-poster.js            (dry-run, safe)
 *   5. Run: node scripts/reddit-poster.js --post     (actually posts)
 *   6. Run: node scripts/reddit-poster.js --schedule (runs daily at 10 AM)
 *
 * ENV VARS NEEDED (.env):
 *   MISTRAL_AI or MISTRAL_API_KEY   — your Mistral key
 *   REDDIT_CLIENT_ID                — from Reddit app settings
 *   REDDIT_CLIENT_SECRET            — from Reddit app settings
 *   REDDIT_USERNAME                 — your Reddit username (no u/)
 *   REDDIT_PASSWORD                 — your Reddit account password
 *   REDDIT_USER_AGENT               — e.g. "PDFKro-bot/1.0 by u/YourUsername"
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const axios = require('axios');
const fs    = require('fs');
const path  = require('path');

// ─── Config ────────────────────────────────────────────────────────────────

const SITE_URL   = 'https://pdfkro.com';
const SITE_NAME  = 'PDFKro';
const DRY_RUN    = !process.argv.includes('--post');
const SCHEDULE   = process.argv.includes('--schedule');

/** Subreddits and their character limits / link rules.
 *  allow_links: whether the sub allows direct link posts (vs text-only).
 *  self_promo_ok: whether mentioning a free tool in a text post is acceptable per sub rules.
 */
const SUBREDDITS = [
  { name: 'artificial',          type: 'text', max_title: 300, self_promo_ok: true  },
  { name: 'ChatGPT',             type: 'text', max_title: 300, self_promo_ok: true  },
  { name: 'productivity',        type: 'text', max_title: 300, self_promo_ok: true  },
  { name: 'pdf',                 type: 'text', max_title: 300, self_promo_ok: true  },
  { name: 'ArtificialIntelligence', type: 'text', max_title: 300, self_promo_ok: true },
  { name: 'MachineLearning',     type: 'text', max_title: 300, self_promo_ok: false },
  { name: 'webdev',              type: 'text', max_title: 300, self_promo_ok: true  },
  { name: 'LocalLLaMA',          type: 'text', max_title: 300, self_promo_ok: true  },
  { name: 'learnmachinelearning',type: 'text', max_title: 300, self_promo_ok: true  },
  { name: 'technology',          type: 'text', max_title: 300, self_promo_ok: false },
];

/** Rotating topic pool — Mistral picks the angle, we supply the theme */
const TOPIC_POOL = [
  'How to chat with a PDF using RAG AI in 2026',
  'Using AI to edit PDF files with natural language commands',
  'Answer Engine Optimization (AEO) for document-heavy websites',
  'Best free AI PDF tools in 2026 (no sign-up)',
  'How to merge and split PDFs automatically with AI',
  'RAG (Retrieval Augmented Generation) explained simply with a PDF example',
  'Why AI PDF chatbots are replacing manual document review',
  'Convert PDFs to Word/Excel/JSON using free online tools',
  'How to extract data from PDFs automatically using AI',
  'The future of document workflows: AI-native PDF platforms',
  'Tips for reducing PDF file size without quality loss',
  'How to add watermarks and page numbers to PDFs in bulk',
  'AI Overviews and how PDF content can rank in them',
  'Building a personal knowledge base from PDF documents using RAG',
  'Free alternatives to Adobe Acrobat in 2026',
];

// ─── State file (tracks last-post timestamps per subreddit) ───────────────

const STATE_FILE = path.join(__dirname, '.reddit-state.json');

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
  catch { return {}; }
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

/** Returns true if we posted to this subreddit within the last 23 hours */
function recentlyPosted(state, subreddit) {
  const last = state[subreddit];
  if (!last) return false;
  return (Date.now() - new Date(last).getTime()) < 23 * 60 * 60 * 1000;
}

// ─── Mistral content generator ────────────────────────────────────────────

async function generateRedditPost(topic, subreddit, allowSelfPromo) {
  const apiKey = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;
  if (!apiKey) throw new Error('MISTRAL_AI / MISTRAL_API_KEY not set in .env');

  const promoLine = allowSelfPromo
    ? `You may naturally mention "${SITE_NAME}" (${SITE_URL}) ONCE at the end as a free tool the reader can try — only if it genuinely fits. Do NOT make the post feel like an ad.`
    : `Do NOT mention any specific website or product. Keep it purely educational.`;

  const prompt = `You are a knowledgeable Reddit user posting genuinely helpful content in r/${subreddit}.

Topic: "${topic}"

Write a Reddit text post with:
- A compelling, curiosity-driven title (max 200 chars, no clickbait, no ALL CAPS)
- A helpful body post (250–450 words) that:
  * Genuinely educates the reader
  * Uses markdown (bold **text**, bullet points with -, code with \`backticks\`)
  * Reads like a real person sharing knowledge, NOT a marketing post
  * Includes practical tips or an explanation the community will find valuable
  ${promoLine}

Return ONLY valid JSON (no markdown fences):
{
  "title": "Post title here",
  "body": "Full post body in Reddit markdown..."
}`;

  const res = await axios.post('https://api.mistral.ai/v1/chat/completions', {
    model: 'mistral-small-latest',
    temperature: 0.75,
    max_tokens: 1024,
    messages: [{ role: 'user', content: prompt }],
  }, {
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    timeout: 60000,
  });

  const raw = res.data?.choices?.[0]?.message?.content || '';
  const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
  if (s === -1 || e === -1) throw new Error('No JSON in Mistral response');

  const d = JSON.parse(raw.slice(s, e + 1));
  return {
    title: String(d.title || 'AI PDF Tools in 2026').slice(0, 300),
    body:  String(d.body  || ''),
  };
}

// ─── Reddit poster (snoowrap) ─────────────────────────────────────────────

async function postToReddit(subreddit, title, body) {
  let snoowrap;
  try {
    snoowrap = require('snoowrap');
  } catch {
    throw new Error('snoowrap not installed. Run: npm install snoowrap');
  }

  const r = new snoowrap({
    userAgent:    process.env.REDDIT_USER_AGENT    || `${SITE_NAME}-bot/1.0`,
    clientId:     process.env.REDDIT_CLIENT_ID,
    clientSecret: process.env.REDDIT_CLIENT_SECRET,
    username:     process.env.REDDIT_USERNAME,
    password:     process.env.REDDIT_PASSWORD,
  });

  const post = await r.getSubreddit(subreddit).submitSelfpost({ title, text: body });
  return `https://reddit.com${post.permalink}`;
}

// ─── Main runner ──────────────────────────────────────────────────────────

async function run() {
  console.log(`\n🤖  PDFKro Reddit Post Generator`);
  console.log(`    Mode: ${DRY_RUN ? '📋 DRY-RUN (review only — use --post to actually post)' : '🚀 LIVE POST'}`);
  console.log(`    Time: ${new Date().toLocaleString()}\n`);

  const state = loadState();

  // Pick up to 3 subreddits that haven't been posted to recently
  const eligible = SUBREDDITS.filter(s => !recentlyPosted(state, s.name));

  if (eligible.length === 0) {
    console.log('⏳  All subreddits were posted to within the last 23 hours. Try again tomorrow.');
    return;
  }

  // Pick 3 random targets and 3 random topics
  const targets = eligible.sort(() => Math.random() - 0.5).slice(0, 3);
  const topics  = [...TOPIC_POOL].sort(() => Math.random() - 0.5).slice(0, targets.length);

  console.log(`📌  Generating ${targets.length} post(s)...\n`);

  for (let i = 0; i < targets.length; i++) {
    const sub   = targets[i];
    const topic = topics[i];

    console.log(`─────────────────────────────────────────`);
    console.log(`[${i + 1}/${targets.length}] r/${sub.name}`);
    console.log(`Topic: "${topic}"`);
    console.log(`Self-promo allowed: ${sub.self_promo_ok ? 'Yes' : 'No'}`);

    try {
      const post = await generateRedditPost(topic, sub.name, sub.self_promo_ok);

      console.log(`\n📝 TITLE:\n${post.title}`);
      console.log(`\n📄 BODY:\n${post.body}`);

      if (DRY_RUN) {
        console.log(`\n✅  [DRY-RUN] Would post to r/${sub.name} — not sent.`);
      } else {
        const url = await postToReddit(sub.name, post.title, post.body);
        state[sub.name] = new Date().toISOString();
        saveState(state);
        console.log(`\n✅  Posted! ${url}`);
      }

      // Save generated drafts to a local file for review
      const draftsFile = path.join(__dirname, 'reddit-drafts.json');
      let drafts = [];
      try { drafts = JSON.parse(fs.readFileSync(draftsFile, 'utf8')); } catch { /* new file */ }
      drafts.push({
        generatedAt: new Date().toISOString(),
        subreddit:   sub.name,
        topic,
        title:       post.title,
        body:        post.body,
        posted:      !DRY_RUN,
      });
      fs.writeFileSync(draftsFile, JSON.stringify(drafts, null, 2));

    } catch (err) {
      console.error(`\n❌  Error for r/${sub.name}: ${err.message}`);
    }

    // Wait 8 seconds between Mistral calls to respect rate limits
    if (i < targets.length - 1) {
      console.log('\n⏳  Waiting 8s before next generation...\n');
      await new Promise(r => setTimeout(r, 8000));
    }
  }

  console.log(`\n─────────────────────────────────────────`);
  console.log(`📁  All drafts saved to: scripts/reddit-drafts.json`);
  if (DRY_RUN) {
    console.log(`💡  To actually post, run:  node scripts/reddit-poster.js --post`);
  }
  console.log('Done.\n');
}

// ─── Scheduler (daily at 10:00 AM) ───────────────────────────────────────

function scheduleDaily() {
  function msUntil10AM() {
    const now  = new Date();
    const next = new Date(now);
    next.setHours(10, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    return next - now;
  }

  const delay = msUntil10AM();
  const hours = (delay / 3600000).toFixed(1);
  console.log(`🕐  Scheduler active — first run in ${hours}h (daily at 10:00 AM)\n`);

  const tick = () => {
    run().catch(err => console.error('Scheduler error:', err.message));
    setTimeout(tick, 24 * 60 * 60 * 1000); // repeat every 24h
  };

  setTimeout(tick, delay);
}

// ─── Entry point ──────────────────────────────────────────────────────────

if (SCHEDULE) {
  scheduleDaily();
} else {
  run().catch(err => {
    console.error('Fatal error:', err.message);
    process.exit(1);
  });
}
