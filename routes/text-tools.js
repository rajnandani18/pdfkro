const express = require('express');
const router = express.Router();

router.get('/word-counter', (req, res) => {
  res.render('word-counter');
});

router.get('/character-counter', (req, res) => {
  res.render('character-counter');
});

router.get('/fancy-text', (req, res) => {
  res.render('fancy-text');
});

router.get('/case-converter', (req, res) => {
  res.render('case-converter');
});

router.get('/remove-duplicates', (req, res) => {
  res.render('remove-duplicates');
});

router.get('/text-sorter', (req, res) => {
  res.render('text-sorter');
});

router.get('/random-text', (req, res) => {
  res.render('random-text');
});

router.get('/lorem-ipsum', (req, res) => {
  res.render('lorem-ipsum');
});

router.get('/password-generator', (req, res) => {
  res.render('password-generator');
});

router.get('/password-strength', (req, res) => {
  res.render('password-strength');
});

router.get('/slug-generator', (req, res) => {
  res.render('slug-generator');
});

module.exports = router;
