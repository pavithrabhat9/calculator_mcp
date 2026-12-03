import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
app.use(express.json({ limit: "24kb" }));

// Render health check
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

function createMcpServer() {
  const server = new McpServer({
    name: "calculator-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "calculate",
    {
      title: "Calculator",
      description: "Perform basic arithmetic: add, subtract, multiply, or divide two numbers.",
      inputSchema: z.object({
        operation: z.enum(["add", "subtract", "multiply", "divide"]),
        a: z.number().describe("First number"),
        b: z.number().describe("Second number"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ operation, a, b }) => {
      if (operation === "divide" && b === 0) {
        return {
          isError: true,
          content: [{ type: "text", text: "Cannot divide by zero." }],
        };
      }
      const result =
        operation === "add"
          ? a + b
          : operation === "subtract"
            ? a - b
            : operation === "multiply"
              ? a * b
              : a / b;
      return {
        content: [{ type: "text", text: JSON.stringify({ operation, a, b, result }) }],
      };
    },
  );

  return server;
}

// Stateless Streamable HTTP MCP endpoint
app.post("/mcp", async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("[MCP] Error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
});

// Stateless server does not support GET SSE streams or DELETE sessions
app.all("/mcp", (_req, res) => {
  res.set("Allow", "POST").status(405).json({ error: "method_not_allowed" });
});

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`Calculator MCP running on http://localhost:${port}/mcp`);
});
