import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  return readFile(new URL("../out/index.html", import.meta.url), "utf8");
}

test("statically renders Batako Studio", async () => {
  const html = await render();
  assert.match(html, /<title>cat README\.md # Batako<\/title>/i);
  assert.match(html, /<meta name="description" content="Batakoのインタラクティブシェル。"\/>/);
  assert.match(
    html,
    /<link rel="canonical" href="https:\/\/shell\.batako\.net\/?"\/>/,
  );
  assert.doesNotMatch(html, /ポートフォリオ|portfolio/i);
  assert.match(
    html,
    /rel="icon"[^>]*href="(?:https:\/\/shell\.batako\.net)?\/favicon\.svg"/i,
  );
  assert.match(html, /Batako Studio workstation console/);
  assert.match(html, /aria-label="電源を入れる"/);
  assert.match(html, /YUKI\.N&gt;/);
  assert.match(html, /READY\?/);
  assert.match(html, /os-power-off/);
  assert.doesNotMatch(html, /<svg class="power-speed-lines"/);
  assert.match(html, /<svg class="power-badge-banana"/);
  assert.doesNotMatch(html, /\[sound:/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/i);
});

test("keeps the workstation static and sandboxed", async () => {
  const [terminal, globals, page, layout, packageJson, amplifyConfig, specMatrix, sitemap, robots] = await Promise.all([
    readFile(new URL("../app/terminal.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../amplify.yml", import.meta.url), "utf8"),
    readFile(new URL("./SPEC_MATRIX.md", import.meta.url), "utf8"),
    readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8"),
    readFile(new URL("../public/robots.txt", import.meta.url), "utf8"),
  ]);

  assert.match(terminal, /const vfs = directory/);
  assert.match(terminal, /import \{ version \} from "\.\.\/package\.json";/);
  assert.match(terminal, /BATKO SYSTEMS BIOS v\$\{version\}/);
  assert.match(terminal, /shell\.batako\.net v\$\{version\}/);
  const lockfile = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url), "utf8"));
  assert.equal(lockfile.version, JSON.parse(packageJson).version);
  assert.equal(lockfile.packages[""].version, JSON.parse(packageJson).version);
  assert.match(terminal, /Firmware Core: SeaBIOS-compatible/);
  assert.match(terminal, /Debian GNU\/Linux 13 workstation tty1/);
  assert.match(terminal, /VirtIO Block Device \/dev\/vda/);
  assert.doesNotMatch(terminal, /SATA0|6\.12\.0-generic/);
  assert.doesNotMatch(terminal, /BATKO Boot Manager|6\.12\.0-batako|BATKO_VDISK/);
  assert.doesNotMatch(terminal, /Portfolio/);
  assert.doesNotMatch(terminal, /terminal-window|terminal-bar|terminal-footer/);
  assert.match(terminal, /shell syntax is not supported/);
  assert.doesNotMatch(terminal, /\beval\s*\(/);
  assert.match(globals, /\.completion-list\s*\{[^}]*display:\s*flex/s);
  assert.match(globals, /\.input-line input\s*\{[^}]*font:\s*inherit/s);
  assert.match(globals, /\.input-line input\s*\{[^}]*color:\s*var\(--ink\)/s);
  assert.match(globals, /\.auto-input\s*\{[^}]*color:\s*var\(--ink\)/s);
  assert.match(
    globals,
    /\.completion-candidate-active\s*\{[^}]*background:\s*var\(--ink\)[^}]*color:\s*var\(--black\)/s,
  );
  assert.match(globals, /\.crt-active:not\(\.os-shell\) \.crt-instability\s*\{[^}]*animation:/s);
  assert.match(globals, /\.power-stage\s*\{[^}]*position:\s*fixed/s);
  assert.match(globals, /\.power-stage\s*\{[^}]*cursor:\s*default/s);
  assert.match(globals, /\.power-display\s*\{[^}]*cursor:\s*pointer/s);
  assert.match(terminal, /className="power-floppy-slot"/);
  assert.match(terminal, /className="power-badge"/);
  assert.match(globals, /--power-case-height:[^;]*13\.6 \/ 9\.6/);
  assert.doesNotMatch(globals, /\.power-chassis::before\s*\{/);
  assert.match(globals, /\.power-chassis\s*\{[^}]*left:\s*50%/s);
  assert.match(globals, /\.power-display\s*\{[^}]*--power-inline-inset:\s*calc\(\(100% - var\(--power-display-width\)\) \/ 2\)/s);
  assert.match(globals, /\.power-chassis::after\s*\{[^}]*feTurbulence[^}]*pointer-events:\s*none/s);
  assert.doesNotMatch(terminal, /className="power-switch"/);
  assert.match(globals, /\.power-display::after\s*\{[^}]*repeating-linear-gradient[^}]*0\.055[^}]*pointer-events:\s*none/s);
  assert.doesNotMatch(globals, /\.power-display::after\s*\{[^}]*animation:/s);
  assert.match(globals, /\.power-message\s*\{[^}]*gap:\s*clamp\([^}]*text-shadow:/s);
  assert.match(globals, /\.power-message-cursor\s*\{[^}]*animation:\s*power-message-cursor-blink/s);
  assert.match(globals, /\.boot-cursor-hidden,\s*\.boot-cursor-hidden \*\s*\{[^}]*cursor:\s*none\s*!important/s);
  assert.match(globals, /\.power-display\s*\{[^}]*transition:\s*transform 1120ms/s);
  assert.match(globals, /\.power-speed-lines\s*\{[^}]*pointer-events:\s*none[^}]*animation:\s*power-speed-burst/s);
  assert.match(globals, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.power-speed-lines\s*\{[^}]*display:\s*none/);
  assert.match(globals, /\.os-powering-on \.power-display\s*\{[^}]*transform:[^}]*scale\(/s);
  assert.match(globals, /\.os-powering-on \.power-display::before\s*\{[^}]*opacity:\s*0/s);
  assert.match(globals, /\.os-powering-on \.power-glass,\s*\.os-powering-on \.power-display::after\s*\{[^}]*display:\s*none/s);
  assert.match(globals, /\.os-powering-on \.power-message\s*\{[^}]*text-shadow:\s*none/s);
  assert.doesNotMatch(globals, /\.crt-settled/);
  assert.match(globals, /\.crt-instability\s*\{[^}]*z-index:\s*1/s);
  assert.doesNotMatch(globals, /\.(?:os-screen|crt-active)::after\b/);
  assert.match(globals, /\.scanlines::after\s*\{[^}]*pointer-events:\s*none[^}]*feTurbulence/s);
  assert.match(globals, /\.scanlines\s*\{[^}]*opacity:\s*0\.03/s);
  assert.doesNotMatch(
    globals,
    /\.crt-active:not\(\.os-shell\) \.console-scroll\s*\{[^}]*text-shadow:/s,
  );
  assert.match(globals, /\.crt-active:not\(\.os-shell\) \.console-scroll\s*\{[^}]*filter:\s*url\("#crt-phosphor-screen"\)/s);
  assert.match(globals, /\.crt-phosphor-mask\s*\{[^}]*pointer-events:\s*none[^}]*background-size:\s*3px 3px/s);
  assert.match(terminal, /<feDisplacementMap[^>]*in2="curvature"[^>]*result="warped"/);
  assert.match(terminal, /<feGaussianBlur in="warped"/);
  assert.match(terminal, /<feMergeNode in="softHalo" \/>\s*<feMergeNode in="warped" \/>/);
  const displacement = await readFile(new URL("../out/images/crt-displacement.png", import.meta.url));
  assert.equal(displacement.subarray(1, 4).toString(), "PNG");
  assert.doesNotMatch(globals, /filter:\s*brightness/);
  assert.match(globals, /\.crt-active\.os-boot \.console-scroll\s*\{[^}]*filter:\s*drop-shadow\([^}]*animation:\s*none/s);
  assert.match(globals, /\.os-shell \.crt-instability\s*\{[^}]*display:\s*none/s);
  assert.match(globals, /\.os-shell \.terminal-output\s*\{[^}]*text-shadow:/s);
  assert.doesNotMatch(globals, /\.crt-active \.console-scroll\s*\{[^}]*filter:/s);
  assert.match(globals, /@keyframes crt-signal-jitter/);
  assert.match(globals, /\.boot-cursor-hidden \.inline-cursor\s*\{[^}]*height:\s*0;[^}]*vertical-align:\s*baseline/s);
  assert.match(globals, /\.boot-cursor-hidden \.inline-cursor::after\s*\{[^}]*bottom:\s*-0\.38em;[^}]*height:\s*1em/s);
  assert.match(globals, /\.boot-brand\s*\{[^}]*color:\s*#e6e6e6/s);
  assert.match(globals, /\.boot-bios-dim\s*\{[^}]*color:\s*#747874/s);
  assert.match(globals, /\.boot-kernel\s*\{[^}]*color:\s*#aeb5b0/s);
  assert.match(globals, /\.boot-status-ok\s*\{[^}]*color:\s*#87a98c/s);
  assert.match(globals, /\.boot-status-failed\s*\{[^}]*color:\s*#c4776b/s);
  assert.match(page, /<Terminal \/>/);
  assert.match(layout, /lang="ja"/);
  assert.match(layout, /metadataBase:\s*new URL\("https:\/\/shell\.batako\.net"\)/);
  assert.match(layout, /canonical:\s*"\/"/);
  assert.match(layout, /icon:\s*"\/favicon\.svg"/);
  assert.match(packageJson, /"node": "24\.x"/);
  assert.match(packageJson, /"name": "shell\.batako\.net"/);
  assert.match(amplifyConfig, /^\s*baseDirectory: \.next$/m);
  assert.match(sitemap, /<loc>https:\/\/shell\.batako\.net\/<\/loc>/);
  assert.doesNotMatch(sitemap, /<lastmod>/);
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/shell\.batako\.net\/sitemap\.xml$/m);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.doesNotMatch(specMatrix, /- \[ \]/);
});
