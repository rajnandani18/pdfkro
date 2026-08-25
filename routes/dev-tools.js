const express = require('express');
const router = express.Router();

router.get('/json-formatter', (req, res) => {
  res.render('json-formatter');
});

router.get('/json-validator', (req, res) => {
  res.render('json-validator');
});

router.get('/html-beautifier', (req, res) => {
  res.render('html-beautifier');
});

router.get('/css-minifier', (req, res) => {
  res.render('css-minifier');
});

router.get('/js-minifier', (req, res) => {
  res.render('js-minifier');
});

router.get('/base64', (req, res) => {
  res.render('base64');
});

router.get('/url-encode', (req, res) => {
  res.render('url-encode');
});

router.get('/regex-tester', (req, res) => {
  res.render('regex-tester');
});

router.get('/timestamp', (req, res) => {
  res.render('timestamp');
});

router.get('/markdown', (req, res) => {
  res.render('markdown');
});

module.exports = router;
