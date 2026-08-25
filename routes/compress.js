const express = require('express');
const router = express.Router();
const multer = require('multer');
const { PDFDocument } = require('pdf-lib');

const upload = multer({ storage: multer.memoryStorage() });

router.get('/compress-pdf', (req, res) => {
  res.render('compress');
});

router.post('/compress', upload.single('pdfFile'), async (req, res) => {
  if (!req.file || req.file.mimetype !== 'application/pdf') {
    return res.status(400).send('Please upload a valid PDF file.');
  }

  try {
    const pdfDoc = await PDFDocument.load(req.file.buffer);

    // Remove metadata to reduce size
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('PDFKro');
    pdfDoc.setCreator('PDFKro');

    // Save with object streams enabled for better compression
    const compressedPdfBytes = await pdfDoc.save({ useObjectStreams: true });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename=compressed.pdf');
    res.send(Buffer.from(compressedPdfBytes));
  } catch (err) {
    console.error('Compression error:', err);
    res.status(500).send('Error compressing PDF');
  }
});

// 301 Redirect old URL path to the canonical /compress-pdf
router.get('/compress', (req, res) => {
  res.redirect(301, '/compress-pdf');
});

module.exports = router;
