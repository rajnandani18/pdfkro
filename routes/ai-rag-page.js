const express = require('express');
const router  = express.Router();
router.get('/ai-rag', (req, res) => res.render('ai-rag'));
module.exports = router;
