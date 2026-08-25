# PDFKro – AI PDF Workspace, LLD Designer & Collaborative Whiteboard

Welcome to **PDFKro** (PDF-Verse), an all-in-one productivity suite featuring AI-powered PDF editing, developer tools, an AI Low-Level Design (LLD) architect canvas, and a collapsible AI collaborative drawing whiteboard.

---

## 🚀 Key Features

### 1. AI Whiteboard & Diagram Editor (`/eraser`)
A Canva-style collaborative diagram and freehand whiteboard drawing tool featuring:
- **Collapsible AI Chatbot Sidebar**: Type your system requirements (e.g., "Zomato Backend Flow") and watch Mistral AI dynamically generate and position the diagram shape cards and connection links on the whiteboard.
- **Hybrid Canvas Engine**:
  - HTML draggable and resizable cards (Rectangles, Circles, and textboxes).
  - Absolute HTML5 canvas overlay for freehand pencil sketching and drawing.
  - SVG connection layer drawing bezier relation lines with snapping arrow-heads.
- **Image Ingestion**: Upload images directly onto the canvas grid as movable blocks.
- **Local Storage Cache**: Automatically saves and loads your canvas state (shapes, freehand strokes, and wire connections) on page reloads.
- **HTML5 Fullscreen API**: Maximize your workspace to full screen for distraction-free diagramming.

### 2. AI Low-Level Design (LLD) Architect Canvas (`/lld-design`)
An interactive canvas designed to map low-level OOP design structures using Mistral AI:
- Generates Class boxes, fields, methods, and relationships dynamically.
- Draws cubic bezier routing paths between gateways, controllers, services, databases, caches, and websocket layers.
- Shows design pattern rationales and TypeScript-style mock templates (Observer, Factory, Singleton, etc.).
- Space-drag panning and wheel zooming.

### 3. AI PDF Assistant & RAG
- **AI Free PDF Editor (`/ai-edit`)**: Type natural language commands (e.g., "remove pages 2-4, rotate page 1, add watermark DRAFT") to modify PDFs automatically.
- **AI PDF Chat / RAG (`/ai-rag`)**: Upload a PDF and chat with its content directly using semantic search retrieval.

### 4. Core PDF & Conversion Tools
- **Organize PDFs**: Merge, Split, Edit, Rotate, Watermark, Compress, Delete pages, and Add page numbers.
- **File Converters**: PDF to Word, Excel, PPT, JPG, PNG, TIFF, JSON, and Text. Word to PDF creator.

### 5. Developer & SEO Utilities
- **Dev Tools**: JSON Formatter & Validator, HTML Beautifier, CSS & JS Minifiers, Base64 Encoder/Decoder, URL Encoder/Decoder, Regex Tester, Epoch Timestamp converter, and Markdown Preview.
- **SEO & AI Tools**: Meta Tags Generator, Robots.txt Generator, XML Sitemap Generator, Keyword Density Analyzer, OG Tag Preview, SERP Preview, YouTube Tags and Hashtags Generators, and AI Caption Writer.

---

## 🛠️ Tech Stack
- **Backend**: Node.js, Express
- **Frontend Views**: EJS, HTML5 Canvas, SVG connection paths, vanilla Javascript, Bootstrap, FontAwesome
- **Styling**: Modern dark-focused glassmorphism styling
- **AI Orchestrator**: Mistral AI API (`mistral-small-latest`)
- **Localization**: Multi-lingual i18n support supporting 11 languages (English, Hindi, Telugu, Tamil, Bengali, Marathi, Spanish, French, Portuguese, German, and Arabic).

---

## ⚙️ Installation & Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/rajnandani18/pdfkro.git
   cd pdfkro
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Create a `.env` file in the project root:
   ```env
   PORT=8080
   BASE_URL=https://pdfkro.com
   MISTRAL_AI=your_mistral_api_key_here
   GSC_SERVICE_ACCOUNT_JSON='{"type": "service_account", ...}'
   ```

4. **Launch the server:**
   ```bash
   node index.js
   ```
   Open your browser at **`http://localhost:8080`** to view the app!

---

## 🌐 Google Search Console (GSC) Indexing
The codebase contains built-in sitemap generation and indexing scripts under `scripts/`. To submit static pages and translations dynamically to GSC:
```bash
node scripts/index-all.js
```
To submit only `/lld-design` language alternate paths:
```bash
node scripts/index-lld.js
```
