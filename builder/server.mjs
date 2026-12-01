// Minimal HTTP build server: receives a Flutter project zip, runs `flutter create .` + `flutter build apk --release`, returns the APK.
import { createServer } from "node:http";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, stdio: "pipe", timeout: 600_000 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed:\n${r.stderr?.toString().slice(-2000)}`);
};

const server = createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/build") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const zip = Buffer.concat(chunks);
    if (zip.length === 0 || zip.length > 10 * 1024 * 1024) { res.writeHead(400); res.end("Bad zip"); return; }
    const dir = await mkdtemp(join(tmpdir(), "studio-build-"));
    try {
      await writeFile(join(dir, "project.zip"), zip);
      run("unzip", ["-q", "project.zip"], dir);
      run("flutter", ["create", ".", "--project-name", "studio_app", "--platforms", "android"], dir);
      run("flutter", ["pub", "get"], dir);
      run("flutter", ["build", "apk", "--release"], dir);
      const { readFile } = await import("node:fs/promises");
      const apk = await readFile(join(dir, "build/app/outputs/flutter-apk/app-release.apk"));
      res.writeHead(200, { "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": 'attachment; filename="app-release.apk"' });
      res.end(apk);
    } catch (error) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(error instanceof Error ? error.message : "Build failed");
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
    return;
  }
  res.writeHead(404); res.end("Not found");
});

server.listen(3100, "0.0.0.0", () => console.log("builder listening on 3100"));
