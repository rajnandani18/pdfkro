const express = require('express');
const router = express.Router();

router.get('/meta-tags', (req, res) => {
  res.render('meta-tags');
});

router.get('/robots-txt', (req, res) => {
  res.render('robots-txt');
});

router.get('/sitemap', (req, res) => {
  res.render('sitemap');
});

router.get('/keyword-density', (req, res) => {
  res.render('keyword-density');
});

router.get('/og-preview', (req, res) => {
  res.render('og-preview');
});

router.get('/serp-preview', (req, res) => {
  res.render('serp-preview');
});

router.get('/youtube-tags', (req, res) => {
  res.render('youtube-tags');
});

router.get('/hashtags', (req, res) => {
  res.render('hashtags');
});

router.get('/ai-captions', (req, res) => {
  res.render('ai-captions');
});

module.exports = router;
