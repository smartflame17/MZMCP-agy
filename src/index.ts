#!/usr/bin/env node
import http from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createRmmzMcpServer } from "./server.js";

interface CliArgs {
  projectPath?: string;
  transport: "stdio" | "http";
  port: number;
  host: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    transport: "stdio",
    port: 3100,
    host: "127.0.0.1",
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if ((token === "--project" || token === "-p") && argv[i + 1]) {
      args.projectPath = argv[++i];
    } else if (token === "--transport" && argv[i + 1]) {
      const val = argv[++i];
      if (val === "stdio" || val === "http") args.transport = val;
    } else if (token === "--port" && argv[i + 1]) {
      const p = Number(argv[++i]);
      if (Number.isInteger(p) && p > 0 && p < 65536) args.port = p;
    } else if (token === "--host" && argv[i + 1]) {
      args.host = argv[++i];
    }
  }
  return args;
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));

  if (cli.transport === "http") {
    const httpServer = http.createServer(async (req, res) => {
      if (req.url !== "/mcp") {
        res.statusCode = 404;
        res.end("Not Found (MCP endpoint is /mcp)");
        return;
      }
      const { server } = createRmmzMcpServer({ projectPath: cli.projectPath });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res);
    });

    httpServer.listen(cli.port, cli.host, () => {
      console.error(
        `rmmz-mcp Streamable HTTP server listening at http://${cli.host}:${cli.port}/mcp`
      );
    });
    return;
  }

  const { server } = createRmmzMcpServer({ projectPath: cli.projectPath });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal error in rmmz-mcp:", err);
  process.exit(1);
});
