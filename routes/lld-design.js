const express = require('express');
const axios = require('axios');

const router = express.Router();

// GET page handler
router.get('/lld-design', (req, res) => {
  res.render('lld-design');
});

// POST API handler for LLD Design chat prompt
router.post('/api/lld-design', async (req, res) => {
  const { systemPrompt, history = [] } = req.body;
  if (!systemPrompt || typeof systemPrompt !== 'string') {
    return res.status(400).json({ error: 'System description prompt is required.' });
  }

  const apiKey = process.env.MISTRAL_AI || process.env.MISTRAL_API_KEY;
  
  // Strict System instructions for Mistral AI
  const systemInstruction = `You are an expert system design and LLD (Low-Level Design) architect.
Generate a comprehensive, solid LLD structure for the requested system.

You must output ONLY a raw JSON object matching the schema below.
DO NOT wrap the output in markdown code blocks like \`\`\`json. Output ONLY the JSON string.

Schema:
{
  "systemName": "Name of the system (e.g. Google Docs Editor)",
  "explanation": "A concise paragraph summarizing the architectural layers and class distribution.",
  "nodes": [
    {
      "id": "unique_lowercase_id",
      "name": "ClassNameOrService",
      "type": "controller | service | db | cache | gateway | websocket | entity",
      "x": 100, // Suggest x coordinate for visual layout (range 50 to 900, spacing: minimum 250px apart)
      "y": 100, // Suggest y coordinate for visual layout (range 50 to 500, spacing: minimum 180px apart)
      "description": "Responsibilities of this class/service.",
      "properties": ["- fieldName: Type", "- dbConnection: Pool"],
      "methods": ["+ methodName(param: Type): ReturnType", "+ save(): Boolean"]
    }
  ],
  "connections": [
    {
      "from": "source_node_id",
      "to": "target_node_id",
      "label": "Uses | SQL Query | Broadcasts | Inherits | Calls"
    }
  ],
  "patterns": [
    {
      "name": "Design Pattern Name (e.g. Observer Pattern)",
      "rationale": "Why this design pattern fits and how it is applied to the classes.",
      "sampleCode": "Pseudo-code or lightweight JS/TypeScript class structure representing the pattern."
    }
  ]
}

Ensure:
1. Solid OOP principles (SOLID) are followed.
2. The coordinates (x, y) place components in a logical data-flow: gateways/controllers at the top (low y), services in the middle, and databases/caches/queues at the bottom (high y).
3. The JSON must be strictly parsable without syntax errors.`;

  // Build message history
  const messages = [
    { role: 'system', content: systemInstruction }
  ];

  // Include previous history for refinement
  for (const msg of history) {
    if (msg.role && msg.content) {
      messages.push({ role: msg.role, content: msg.content });
    }
  }

  // Add the current prompt
  messages.push({ role: 'user', content: `Generate or refine LLD for: ${systemPrompt}` });

  if (!apiKey) {
    console.warn('[LLD-Design] Mistral API key is missing. Using local mock generator fallback.');
    return res.json(getMockFallback(systemPrompt));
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

    // Parse the JSON
    const parsedData = JSON.parse(cleanJsonString);
    res.json(parsedData);
  } catch (err) {
    console.error('[LLD-Design] Mistral API error:', err.message);
    res.status(500).json({
      error: 'Failed to generate design using Mistral AI.',
      message: err.message,
      fallback: getMockFallback(systemPrompt)
    });
  }
});

// A robust local mockup generator fallback in case the API key is missing or fails
function getMockFallback(systemName) {
  const normalized = systemName.toLowerCase();
  
  if (normalized.includes('zomato') || normalized.includes('swiggy') || normalized.includes('delivery')) {
    return {
      systemName: "Zomato Food Delivery System LLD",
      explanation: "A robust food delivery service design consisting of controllers to receive orders, coordinate routing with location APIs, manage matching with delivery agents, and update state machines for orders.",
      nodes: [
        {
          id: "api_gateway",
          name: "ApiGatewayController",
          type: "gateway",
          x: 450, y: 50,
          description: "Ingress controller routing user orders, menu views, and agent updates.",
          properties: ["- router: ExpressRouter", "- authService: AuthService"],
          methods: ["+ routeRequest(req, res)", "+ authenticateUser()"]
        },
        {
          id: "order_service",
          name: "OrderService",
          type: "service",
          x: 200, y: 220,
          description: "Coordinates placing orders, updating status, and transactional handling.",
          properties: ["- orderRepo: OrderRepository", "- stateMachine: OrderStateMachine"],
          methods: ["+ createOrder(userId, items): Order", "+ updateOrderState(orderId, state): Boolean"]
        },
        {
          id: "delivery_matcher",
          name: "DeliveryAgentMatcher",
          type: "service",
          x: 700, y: 220,
          description: "Geospatial service that tracks agent locations and matches orders to nearby delivery boys.",
          properties: ["- locationDb: GeoIndex", "- maxMatchRadiusKm: Double"],
          methods: ["+ findNearestAgents(restaurantLoc): List<Agent>", "+ dispatchOrder(orderId, agentId)"]
        },
        {
          id: "database",
          name: "PostgreSQLDatabase",
          type: "db",
          x: 450, y: 450,
          description: "Persistent database for orders, users, menus, and transactional logs.",
          properties: ["- connectionPool: Pool"],
          methods: ["+ query(sql, params): Result", "+ beginTransaction()"]
        }
      ],
      connections: [
        { from: "api_gateway", to: "order_service", label: "Places Order" },
        { from: "api_gateway", to: "delivery_matcher", label: "Fetches Location" },
        { from: "order_service", to: "database", label: "Save Order state" },
        { from: "delivery_matcher", to: "database", label: "Assign Agent ID" }
      ],
      patterns: [
        {
          name: "State Pattern",
          rationale: "Zomato orders progress through distinct states (Placed, Accepted, Preparing, OutForDelivery, Delivered). State pattern isolates behaviour for state changes cleanly.",
          sampleCode: "class OrderState {\n  nextState(order);\n}\nclass PreparingState extends OrderState {\n  nextState(order) { order.setState(new OutForDeliveryState()); }\n}"
        }
      ]
    };
  }

  // Default Mock System (Google Docs Editor)
  return {
    systemName: systemName ? `${systemName} System LLD` : "Google Docs Editor LLD",
    explanation: "A high-concurrency real-time collaboration editor low-level design using dynamic document node trees, Operational Transformation (OT), and client socket synchronization managers.",
    nodes: [
      {
        id: "socket_manager",
        name: "WebSocketSessionManager",
        type: "websocket",
        x: 450, y: 50,
        description: "Manages live websocket connections and bi-directional edit distributions.",
        properties: ["- sessions: Map<String, Socket>", "- activeDocs: ActiveDocRegistry"],
        methods: ["+ onConnect(socket)", "+ broadcastEdit(docId, editChange)"]
      },
      {
        id: "collaboration_service",
        name: "CollaborationService",
        type: "service",
        x: 200, y: 220,
        description: "Performs Operational Transformation (OT) or CRDT resolution to merge concurrent changes.",
        properties: ["- transformer: OtEngine", "- activeBuffers: Map<String, DocBuffer>"],
        methods: ["+ processEdit(editChange): EditResult", "+ mergeChanges(c1, c2): Operation"]
      },
      {
        id: "redis_cache",
        name: "DocumentRedisCache",
        type: "cache",
        x: 700, y: 220,
        description: "High-speed caching layer storing current live document states and transient edit logs.",
        properties: ["- redisClient: RedisClient", "- ttlSeconds: Int"],
        methods: ["+ getDocState(docId): String", "+ cacheDocState(docId, state)"]
      },
      {
        id: "document_db",
        name: "MongoDocumentDatabase",
        type: "db",
        x: 450, y: 450,
        description: "Primary database store saving permanent document hierarchy collections and editing logs.",
        properties: ["- mongoPool: Connection"],
        methods: ["+ loadDocument(docId): Document", "+ saveSnapshot(docId, content)"]
      }
    ],
    connections: [
      { from: "socket_manager", to: "collaboration_service", label: "Forwards live edits" },
      { from: "collaboration_service", to: "redis_cache", label: "Reads/Writes buffer" },
      { from: "collaboration_service", to: "document_db", label: "Periodic save" },
      { from: "socket_manager", to: "redis_cache", label: "Authenticates Session token" }
    ],
    patterns: [
      {
        name: "Command Pattern & Memento Pattern",
        rationale: "Edits are represented as serialized commands. Snapshots are stored using Memento for infinite undo-redo functionality.",
        sampleCode: "interface DocumentCommand {\n  execute();\n  undo();\n}\nclass TextInsertCommand implements DocumentCommand {\n  constructor(pos, text) { ... }\n  execute() { doc.insert(pos, text); }\n  undo() { doc.delete(pos, text.length); }\n}"
      }
    ]
  };
}

module.exports = router;
