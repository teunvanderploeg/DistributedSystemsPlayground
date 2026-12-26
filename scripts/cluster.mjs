// Loopback only. A single shared process group outlives individual tabs.
import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { createServer } from "vite"

const port = 4174
const origin = "http://127.0.0.1:" + port
const pool = spawn("target/release/replica", [], { stdio: ["pipe", "pipe", "inherit"] })
const clients = new Set()
let waiting = false
createInterface({ input: pool.stdout }).on("line", (line) => {
  waiting = false
  for (const res of clients) if (!res.writableNeedDrain) res.write("data: " + line + "\n\n")
})
pool.on("exit", () => process.exit(0))
const timer = setInterval(() => {
  if (!waiting) {
    waiting = true
    pool.stdin.write("tick\n")
  }
}, 25)
const server = await createServer({
  server: { host: "127.0.0.1", port, strictPort: true, cors: false },
  plugins: [
    {
      name: "quorum-workers",
      configureServer(server) {
        server.middlewares.use("/cluster", (req, res) => {
          if (
            req.headers.host !== "127.0.0.1:" + port ||
            (req.headers.origin && req.headers.origin !== origin)
          ) {
            res.writeHead(403).end()
            return
          }
          if (req.method === "GET") {
            res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" })
            clients.add(res)
            res.on("close", () => clients.delete(res))
            return
          }
          if (
            req.method !== "POST" ||
            req.headers.origin !== origin ||
            req.headers["content-type"] !== "application/json"
          ) {
            res.writeHead(400).end()
            return
          }
          let data = ""
          req.setEncoding("utf8")
          req.on("data", (chunk) => {
            data += chunk
            if (data.length > 2048) req.destroy()
          })
          req.on("end", () => {
            try {
              pool.stdin.write(JSON.stringify(JSON.parse(data)) + "\n")
              res.writeHead(204).end()
            } catch {
              res.writeHead(400).end()
            }
          })
        })
      },
    },
  ],
})
await server.listen()
console.log("Five local Raft processes at " + origin + "/?local")
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    clearInterval(timer)
    pool.stdin.end()
  })
