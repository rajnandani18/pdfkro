require('dotenv').config();
const express = require('express')
const bodyParser = require('body-parser')
const mergeRouter = require('./routes/merge');
const splitRouter = require('./routes/split');
const editorRouter = require('./routes/editor');
const watermarkRouter = require('./routes/watermark');
const deleteRouter = require('./routes/delete');
const pageNoRoute = require('./routes/pageno');
const rotatePdf = require('./routes/rotate');
const pdfToWord = require('./routes/pdf-to-word')
const pdfToExcel = require('./routes/pdftoexcel')
const pdfToPpt = require('./routes/pdf-to-ppt')
const pdfToPng = require('./routes/pdf-to-png')
const pdfToJpg = require('./routes/pdf-to-jpg')
const pdfToJson = require('./routes/pdf-to-json');
const pdfToTiff = require('./routes/pdf-to-tiff')
const pdfToTxt = require('./routes/pdf-to-txt')
const wordToPdf = require('./routes/word-to-pdf')
const aiPdfEdit  = require('./routes/ai-pdf-edit')
const aiEditPage = require('./routes/ai-edit-page')
const aiRag      = require('./routes/ai-rag')
const aiRagPage  = require('./routes/ai-rag-page')
const seoRoutes  = require('./routes/seo')
const blogRouter = require('./routes/blog')
const paymentRouter = require('./routes/payment');
const textToolsRouter = require('./routes/text-tools');
const devToolsRouter = require('./routes/dev-tools');
const seoToolsRouter = require('./routes/seo-tools');
const compressRouter = require('./routes/compress');
const i18nMiddleware = require('./middleware/i18n');
const lldDesignRouter = require('./routes/lld-design');
const eraserRouter = require('./routes/eraser');
const cors = require('cors');

const app = express();
const path = require('path');

app.use(cors());
app.use(i18nMiddleware);
app.use((req, res, next) => {
  res.locals.path = req.path;
  next();
});
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.urlencoded({ extended: true }));
app.set('views', path.join(__dirname, '/views'))
app.set('view engine', 'ejs')
app.use(express.static(path.join(__dirname, 'public')));
app.use(mergeRouter);
app.use(splitRouter);
app.use(editorRouter);
app.use(watermarkRouter);
app.use(deleteRouter);
app.use(pageNoRoute);
app.use(rotatePdf);
app.use(pdfToWord);
app.use(pdfToExcel);
app.use(pdfToPpt);
app.use(pdfToPng);
app.use(pdfToJpg);
app.use(pdfToJson)
app.use(pdfToTiff)
app.use(pdfToTxt);
app.use(wordToPdf)
app.use(aiPdfEdit)
app.use(aiEditPage)
app.use(aiRag)
app.use(aiRagPage)
app.use(seoRoutes)
app.use(blogRouter)
app.use(paymentRouter)
app.use(textToolsRouter)
app.use(devToolsRouter)
app.use(seoToolsRouter)
app.use(compressRouter)
app.use(lldDesignRouter)
app.use(eraserRouter)
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
