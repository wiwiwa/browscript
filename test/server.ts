import {
  createServer,
  type Server,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, "fixtures");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
};

async function fixtureHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  let path = decodeURIComponent(url.pathname);
  if (path === "/") path = "/index.html";
  const filePath = join(FIXTURES, path);
  if (!filePath.startsWith(FIXTURES)) {
    res.statusCode = 403;
    res.end("forbidden");
    return;
  }
  try {
    const body = await readFile(filePath);
    res.statusCode = 200;
    res.setHeader("content-type", TYPES[extname(filePath)] ?? "application/octet-stream");
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end("not found");
  }
}

export interface FixtureServer {
  url: string;
  close: () => Promise<void>;
}

export function startFixtureServer(): Promise<FixtureServer> {
  return new Promise((resolve) => {
    const server: Server = createServer(fixtureHandler);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

if (import.meta.main) {
  const port = 8765;
  const server = createServer(fixtureHandler);
  server.listen(port, "127.0.0.1", () => {
    console.log(`Serving test/fixtures/ at http://127.0.0.1:${port}/`);
  });
}
