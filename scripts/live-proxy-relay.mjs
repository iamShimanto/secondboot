// Local unauthenticated CONNECT relay for Playwright Chromium.
// Chromium's own CONNECT to the egress proxy fails (ERR_TUNNEL_CONNECTION_FAILED)
// while curl and a raw socket succeed, so Chromium talks to this relay on
// 127.0.0.1 (no_proxy covers localhost) and the relay opens the real tunnel
// to hatch-egress-proxy:3128 with preemptive Proxy-Authorization, like curl.
// Listens on 127.0.0.1:18080. No credentials are printed or stored here;
// they are read from HTTPS_PROXY at runtime.
import http from "node:http";
import net from "node:net";

const raw = process.env.HTTPS_PROXY || process.env.https_proxy;
const u = new URL(raw);
const auth = "Basic " + Buffer.from(decodeURIComponent(u.username) + ":" + decodeURIComponent(u.password)).toString("base64");
const PHOST = u.hostname, PPORT = Number(u.port || 3128);
const PORT = Number(process.env.RELAY_PORT ?? "18080");

const server = http.createServer((req, res) => {
  // Plain HTTP through the relay (not needed for this crawl, but harmless):
  // forward the absolute-form request via the egress proxy.
  const target = new URL(req.url);
  const upstream = net.connect(PPORT, PHOST, () => {
    upstream.write(`CONNECT ${target.host} HTTP/1.1\r\nHost: ${target.host}\r\nProxy-Authorization: ${auth}\r\n\r\n`);
    let head = Buffer.alloc(0), done = false;
    upstream.once("data", (d) => {
      head = Buffer.concat([head, d]);
      const idx = head.indexOf("\r\n\r\n");
      if (idx === -1) return;
      const status = head.subarray(0, idx).toString();
      if (!status.includes(" 200")) { res.writeHead(502); res.end("upstream CONNECT failed: " + status.split("\r\n")[0]); upstream.destroy(); return; }
      done = true;
      upstream.write(req.method + " " + (target.pathname + target.search) + " HTTP/1.1\r\nHost: " + target.host + "\r\nConnection: close\r\n\r\n");
      const rest = head.subarray(idx + 4);
      if (rest.length) upstream.write(rest);
      upstream.pipe(res); res.on("close", () => upstream.destroy());
    });
  });
  upstream.on("error", () => { if (!res.headersSent) { res.writeHead(502); res.end("relay upstream error"); } });
});
server.on("connect", (req, clt, head) => {
  const [host, port] = req.url.split(":");
  const upstream = net.connect(PPORT, PHOST, () => {
    upstream.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\nProxy-Authorization: ${auth}\r\n\r\n`);
    let buf = Buffer.alloc(0);
    const onData = (d) => {
      buf = Buffer.concat([buf, d]);
      const idx = buf.indexOf("\r\n\r\n");
      if (idx === -1) return;
      upstream.off("data", onData);
      const status = buf.subarray(0, idx).toString();
      if (!status.includes(" 200")) { clt.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); upstream.destroy(); return; }
      clt.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      const rest = buf.subarray(idx + 4);
      if (rest.length) upstream.write(rest);
      if (head.length) upstream.write(head);
      upstream.pipe(clt); clt.pipe(upstream);
    };
    upstream.on("data", onData);
  });
  upstream.on("error", () => { try { clt.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); } catch {} });
  clt.on("error", () => upstream.destroy());
});
server.listen(PORT, "127.0.0.1", () => console.log(`relay listening on 127.0.0.1:${PORT}`));
