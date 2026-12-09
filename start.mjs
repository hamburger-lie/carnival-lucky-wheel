import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
const services = [
  { cwd: "api", args: ["dist/main.js"], env: { CARNIVAL_LOCAL_DB: "1" } },
  {
    cwd: "mobile",
    args: [
      "node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      "5173",
      "--strictPort",
    ],
  },
  {
    cwd: "admin",
    args: [
      "node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      "5174",
      "--strictPort",
    ],
  },
];
const children = services.map((s) =>
  spawn(process.execPath, s.args, {
    cwd: resolve(root, s.cwd),
    env: { ...process.env, ...s.env },
    stdio: "inherit",
    windowsHide: true,
  }),
);
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  children.forEach((c) => c.kill());
}
children.forEach((c) =>
  c.on("exit", (code) => {
    if (code && !stopping) {
      stop();
      process.exitCode = code;
    }
  }),
);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
