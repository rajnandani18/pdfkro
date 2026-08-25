const express = require('express');

const router = express.Router();

router.get('/', (req, res) => {
  res.render('landing');
});

router.get('/ai-edit', (req, res) => {
  res.render('ai-edit');
});

module.exports = router;
