require('dotenv').config();
const blogRouter = require('../routes/blog');

(async () => {
  console.log('=== Starting Manual Generation of 10 Blogs ===');
  try {
    await blogRouter.generateDailyBlogs();
    console.log('\n=== Generation Completed Successfully ===');
    console.log('All 10 blogs have been generated, saved to data/blogs.json, and submitted to Google Search Console for indexing!');
  } catch (err) {
    console.error('\n[ERROR] Generation failed:', err.message);
  }
})();
