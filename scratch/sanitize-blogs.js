const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'data', 'blogs.json');
if (!fs.existsSync(file)) {
  console.error('blogs.json not found!');
  process.exit(1);
}

try {
  const blogs = JSON.parse(fs.readFileSync(file, 'utf8'));
  let updatedCount = 0;
  
  blogs.forEach(blog => {
    if (blog.author === 'PDFKro AI') {
      blog.author = 'PDFKro Team';
      updatedCount++;
    }
    if (blog.aiGenerated === true) {
      blog.aiGenerated = false;
      updatedCount++;
    }
  });
  
  fs.writeFileSync(file, JSON.stringify(blogs, null, 2), 'utf8');
  console.log(`Successfully updated blogs.json. Updated entries/fields: ${updatedCount}`);
} catch (err) {
  console.error('Error processing blogs.json:', err);
  process.exit(1);
}
