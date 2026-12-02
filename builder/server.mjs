// Async APK build server: jobs are started with POST /build (returns a job id immediately),
// polled with GET /status/:id, and downloaded with GET /download/:id. The APK stays in memory until claimed.
import { createServer } from "node:http";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const jobs = new Map();
// job: { id, status, log, apk?, downloaded?, startedAt }
const JOB_TTL_MS = 10 * 60 * 1000;

// Clean up finished jobs older than TTL.
setInterval(() => {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.status !== "building" && now - job.startedAt > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
}, 60_000);

const run = (cmd, args, cwd, job) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (d) => (job.log += d.toString()));
    child.stderr.on("data", (d) => (job.log += d.toString()));
    child.on("error", (error) => reject(error));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`))));
  });

async function buildApk(zip, job) {
  const dir = await mkdtemp(join(tmpdir(), "studio-build-"));
  try {
    await writeFile(join(dir, "project.zip"), zip);
    await run("unzip", ["-q", "project.zip"], dir, job);
    job.log += "\n> flutter create .\n";
    await run("flutter", ["create", ".", "--project-name", "studio_app", "--platforms", "android"], dir, job);
    job.log += "\n> flutter pub get\n";
    await run("flutter", ["pub", "get"], dir, job);
    job.log += "\n> flutter build apk --release\n";
    await run("flutter", ["build", "apk", "--release"], dir, job);
    const apk = await readFile(join(dir, "build/app/outputs/flutter-apk/app-release.apk"));
    job.apk = apk;
    job.status = "done";
    job.log += "\nDone.\n";
  } catch (error) {
    job.status = "error";
    job.log += `\n${error instanceof Error ? error.message : "Build failed"}\n`;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  if (req.method === "POST" && url.pathname === "/build") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const zip = Buffer.concat(chunks);
    if (zip.length === 0 || zip.length > 20 * 1024 * 1024) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("Bad zip");
      return;
    }
    const id = crypto.randomUUID();
    const job: Job = { id, status: "building", log: "", startedAt: Date.now() };
    jobs.set(id, job);
    // Build in the background; the client polls /status/:id.
    void buildApk(zip, job);
    res.writeHead(202, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jobId: id }));
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/status/")) {
    const id = url.pathname.split("/")[2];
    const job = jobs.get(id);
    if (!job) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unknown job" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: job.status, log: job.log.slice(-2000) }));
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/download/")) {
    const id = url.pathname.split("/")[2];
    const job = jobs.get(id);
    if (!job || job.status !== "done" || !job.apk) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end(job ? `Job status: ${job.status}` : "Unknown job");
      return;
    }
    res.writeHead(200, {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": 'attachment; filename="app-release.apk"',
      "Content-Length": String(job.apk.length),
    });
    res.end(job.apk);
    // Keep the job until the TTL purge: a dropped connection can be retried.
    job.downloaded = true;
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

server.listen(3100, "0.0.0.0", () => console.log("builder listening on 3100"));
