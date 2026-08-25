const express = require('express');
const axios = require('axios');
const router = express.Router();

// GET whiteboard page
router.get('/eraser', (req, res) => {
  res.render('eraser');
});

// POST API to generate diagram JSON using Mistral AI
router.post('/api/eraser', async (req, res) => {
  const { prompt, history = [] } = req.body;
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'Prompt is required.' });
  }

  const apiKey = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;

  const systemInstruction = `You are an expert system design whiteboard architect.
Generate a structured diagram representation for the requested system description.

You must output ONLY a raw JSON object matching the schema below.
DO NOT wrap the output in markdown code blocks like \`\`\`json. Output ONLY the JSON string.

Schema:
{
  "diagramName": "Name of the system (e.g. Google Docs)",
  "explanation": "A concise paragraph summarizing the component flow.",
  "shapes": [
    {
      "id": "unique_lowercase_id",
      "type": "rect | circle | text",
      "x": 200, // Suggest x coordinate for visual layout (range 100 to 1200, spacing: minimum 250px apart)
      "y": 150, // Suggest y coordinate for visual layout (range 100 to 800, spacing: minimum 180px apart)
      "width": 140, // standard 140
      "height": 80, // standard 80
      "text": "Name/Title of shape"
    }
  ],
  "connections": [
    {
      "from": "source_shape_id",
      "fromAnchor": "top | bottom | left | right",
      "to": "target_shape_id",
      "toAnchor": "top | bottom | left | right"
    }
  ]
}

Ensure:
1. Solid OOP/System architecture components (e.g., API Gateway, Services, Caches, DBs).
2. Clean layout flow: clients/gateways at left (low x), services in middle, databases/caches at right (high x). Or top-down data flow.
3. Anchors should connect logically (e.g., from right anchor of gateway to left anchor of service).
4. The JSON must be strictly parsable without syntax errors.`;

  const messages = [
    { role: 'system', content: systemInstruction }
  ];

  // Include previous history
  for (const msg of history) {
    if (msg.role && msg.content) {
      messages.push({ role: msg.role, content: msg.content });
    }
  }

  messages.push({ role: 'user', content: `Generate shapes diagram for: ${prompt}` });

  if (!apiKey) {
    console.warn('[Eraser-AI] Mistral API key is missing. Using local mock generator fallback.');
    return res.json(getMockFallback(prompt));
  }

  try {
    const response = await axios.post('https://api.mistral.ai/v1/chat/completions', {
      model: 'mistral-small-latest',
      temperature: 0.2,
      messages: messages
    }, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 30000
    });

    const content = response.data?.choices?.[0]?.message?.content || '';
    
    // Clean up potential markdown formatting block wrapper from response
    let cleanJsonString = content.trim();
    if (cleanJsonString.startsWith('```')) {
      const firstLineEnd = cleanJsonString.indexOf('\n');
      const lastLineStart = cleanJsonString.lastIndexOf('```');
      if (firstLineEnd !== -1 && lastLineStart !== -1) {
        cleanJsonString = cleanJsonString.substring(firstLineEnd + 1, lastLineStart).trim();
      }
    }

    const parsedData = JSON.parse(cleanJsonString);
    res.json(parsedData);
  } catch (err) {
    console.error('[Eraser-AI] Mistral API error:', err.message);
    res.status(500).json({
      error: 'Failed to generate whiteboard using Mistral AI.',
      message: err.message,
      fallback: getMockFallback(prompt)
    });
  }
});

// Robust offline mockup fallback in case API key is missing
function getMockFallback(prompt) {
  const normalized = prompt.toLowerCase();
  
  if (normalized.includes('zomato') || normalized.includes('swiggy') || normalized.includes('delivery') || normalized.includes('food')) {
    return {
      diagramName: "Zomato Delivery Diagram",
      explanation: "Whiteboard setup for food delivery system backend flows.",
      shapes: [
        { id: "client", type: "circle", x: 100, y: 200, width: 90, height: 90, text: "Customer App" },
        { id: "gateway", type: "rect", x: 300, y: 205, width: 130, height: 80, text: "ApiGateway" },
        { id: "order_svc", type: "rect", x: 550, y: 100, width: 140, height: 80, text: "OrderService" },
        { id: "delivery_svc", type: "rect", x: 550, y: 300, width: 140, height: 80, text: "DeliveryService" },
        { id: "db", type: "rect", x: 800, y: 205, width: 140, height: 80, text: "Database" }
      ],
      connections: [
        { from: "client", fromAnchor: "right", to: "gateway", toAnchor: "left" },
        { from: "gateway", fromAnchor: "top", to: "order_svc", toAnchor: "left" },
        { from: "gateway", fromAnchor: "bottom", to: "delivery_svc", toAnchor: "left" },
        { from: "order_svc", fromAnchor: "right", to: "db", toAnchor: "top" },
        { from: "delivery_svc", fromAnchor: "right", to: "db", toAnchor: "bottom" }
      ]
    };
  }

  // Default Fallback
  return {
    diagramName: `${prompt || 'System'} Flow Diagram`,
    explanation: "Auto-generated flow architecture for the whiteboard canvas.",
    shapes: [
      { id: "client", type: "circle", x: 150, y: 200, width: 90, height: 90, text: "Client App" },
      { id: "server", type: "rect", x: 400, y: 205, width: 140, height: 80, text: "Backend Server" },
      { id: "cache", type: "rect", x: 680, y: 100, width: 130, height: 80, text: "Redis Cache" },
      { id: "database", type: "rect", x: 680, y: 300, width: 130, height: 80, text: "Database Store" }
    ],
    connections: [
      { from: "client", fromAnchor: "right", to: "server", toAnchor: "left" },
      { from: "server", fromAnchor: "top", to: "cache", toAnchor: "left" },
      { from: "server", fromAnchor: "bottom", to: "database", toAnchor: "left" }
    ]
  };
}

module.exports = router;
