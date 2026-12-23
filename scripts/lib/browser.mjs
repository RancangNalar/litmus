// Runs a page in headless Edge or Chrome over the DevTools protocol, with no extra packages.
// The browser gets a temporary profile, and only the process started here is closed.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

function findBrowser() {
  const env = process.env;
  const windows = [env["ProgramFiles(x86)"], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean);
  const candidates = [
    env.BROWSER_PATH,
    env.CHROME_PATH,
    ...windows.flatMap((root) => [
      join(root, "Microsoft/Edge/Application/msedge.exe"),
      join(root, "Google/Chrome/Application/chrome.exe"),
    ]),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
  ];
  const found = candidates.find((path) => path && existsSync(path));
  if (!found) throw new Error("No Edge or Chrome found. Set BROWSER_PATH to the executable.");
  return found;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function waitFor(read, what) {
  for (let i = 0; i < 200; i++) {
    const value = await read().catch(() => null);
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** Opens `html` and hands the caller `evaluate`, `screenshot` and the raw protocol `send`. */
export async function withPage(html, run) {
  const dir = await mkdtemp(join(tmpdir(), "litmus-"));
  const file = join(dir, "page.html");
  await writeFile(file, html);
  const child = spawn(
    findBrowser(),
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      // Without this, Edge can restart itself and escape the process started here.
      "--edge-skip-compat-layer-relaunch",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  const exited = new Promise((done) => child.once("exit", done));
  let socket;
  let close = () => {};
  try {
    const port = await waitFor(
      async () => (await readFile(join(dir, "profile", "DevToolsActivePort"), "utf8")).split("\n")[0],
      "the browser",
    );
    const target = await waitFor(async () => {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      return targets.find((t) => t.type === "page");
    }, "a page");
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => {
      socket.onopen = done;
      socket.onerror = () => fail(new Error("Could not connect to the browser"));
    });

    const pending = new Map();
    const errors = [];
    let nextId = 0;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === "Runtime.exceptionThrown") {
        const { exception, text } = message.params.exceptionDetails;
        errors.push(exception?.description ?? text);
      }
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    };
    const send = (method, params = {}) =>
      new Promise((done, fail) => {
        const id = ++nextId;
        pending.set(id, (m) => (m.error ? fail(new Error(m.error.message)) : done(m.result)));
        socket.send(JSON.stringify({ id, method, params }));
      });
    const evaluate = async (expression) => {
      const out = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      const error = out.exceptionDetails;
      if (error) throw new Error(error.exception?.description ?? error.text);
      return out.result.value;
    };
    const screenshot = async (width, scale = 2) => {
      const metrics = { width, deviceScaleFactor: scale, mobile: false };
      await send("Emulation.setDeviceMetricsOverride", { ...metrics, height: 100 });
      const height = await evaluate("Math.ceil(document.body.getBoundingClientRect().height)");
      await send("Emulation.setDeviceMetricsOverride", { ...metrics, height });
      await evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      return Buffer.from(data, "base64");
    };

    close = () => send("Browser.close").catch(() => {});
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Page.navigate", { url: pathToFileURL(file).href });
    await waitFor(() => evaluate("document.readyState === 'complete'"), "the page to load");
    const result = await run({ evaluate, screenshot, send });
    if (errors.length) throw new Error(`The page failed:\n${errors.join("\n")}`);
    return result;
  } finally {
    close();
    await Promise.race([exited, sleep(3000)]);
    if (child.exitCode === null) child.kill();
    socket?.close();
    // The browser can hold the profile for a moment after it exits.
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }).catch(() => {
      console.warn(`Could not remove the temporary folder ${dir}`);
    });
  }
}

/** Escapes a script so that it can sit inside a page. */
export const inline = (script) => `<script>${script.replace(/<\/script/gi, "<\\/script")}</script>`;
