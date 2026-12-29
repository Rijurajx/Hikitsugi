import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { monitorChanges, run } from "./service.ts";
export function serve(quiet: boolean) {
  const token = randomBytes(32).toString("hex");
  let host = "";
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    const deny = (code = 403) => {
      res.writeHead(code);
      res.end();
    };
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    )
      return deny();
    const url = req.url || "";
    try {
      if (url === "/status" || url === "/review") {
        if (req.headers.authorization !== "Bearer " + token) return deny();
        const mutation = url === "/review";
        if (
          mutation
            ? req.method !== "POST" || !req.headers.origin
            : req.method !== "GET"
        )
          return deny();
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return deny(413);
        }
        const result = await run(
          mutation ? "review" : "status",
          mutation ? JSON.parse(body) : {},
        );
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(result));
        return;
      }
      if (
        req.method !== "GET" ||
        (url !== "/" && !/^\/assets\/[\w-]+\.(css|js|svg|woff2)$/.test(url))
      )
        return deny(404);
      res.setHeader(
        "Content-Type",
        {
          js: "text/javascript",
          css: "text/css",
          svg: "image/svg+xml",
          woff2: "font/woff2",
        }[url.split(".").at(-1)!] ?? "text/html",
      );
      res.end(
        fs.readFileSync(
          path.join(
            import.meta.dirname,
            "ui",
            url === "/" ? "index.html" : url,
          ),
        ),
      );
    } catch {
      deny(500);
    }
  });
  server.listen(0, "127.0.0.1", () => {
    server.once("close", monitorChanges());
    const address = server.address();
    if (!address || typeof address === "string") return;
    host = "127.0.0.1:" + address.port;
    const url = "http://" + host + "/#" + token;
    console.log(url);
    if (!quiet)
      spawn(
        process.platform === "darwin"
          ? "open"
          : process.platform === "win32"
            ? "explorer.exe"
            : "xdg-open",
        [url],
        { stdio: "ignore" },
      ).on("error", () => console.error("Open the printed URL."));
  });
  const stop = () => {
    server.close();
    server.closeAllConnections();
  };
  setTimeout(stop, 30 * 60 * 1000).unref();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
