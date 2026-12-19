#!/usr/bin/env node
// Generate THIRD_PARTY_LICENSES.md and public/licenses.html from lockfiles.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mdPath = join(root, "THIRD_PARTY_LICENSES.md");
const htmlPath = join(root, "public", "licenses.html");
const check = process.argv.includes("--check");

const LICENSE_FILE = /^(LICENSE|LICENCE|COPYING|NOTICE|COPYRIGHT)([._-].*)?$/i;
const MPL_CRATES = [
  "cssparser",
  "cssparser-macros",
  "selectors",
  "dtoa-short",
  "option-ext",
];

const CANONICAL = {
  "MPL-2.0": `Mozilla Public License Version 2.0
==================================

The canonical text is published at https://mozilla.org/MPL/2.0/.
Covered Software is provided under the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with a particular source file,
You can obtain one at https://mozilla.org/MPL/2.0/.`,
  "Unicode-3.0": `UNICODE LICENSE V3

Copyright © 1991-2025 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.`,
  "WebView2": `MICROSOFT SOFTWARE LICENSE TERMS
MICROSOFT EDGE WEBVIEW2 SDK

Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice,
  this list of conditions and the following disclaimer.
* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.
* The name of Microsoft Corporation, or the names of its contributors may
  not be used to endorse or promote products derived from this software
  without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.`,
};

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function listLicenseFiles(dir) {
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir)
    .filter((name) => LICENSE_FILE.test(name))
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isFile())
    .sort();
}

function copyrightLines(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /copyright/i.test(line) && line.length < 200)
    .slice(0, 6);
}

function hashText(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

function collectNpm() {
  const lock = readJson(join(root, "package-lock.json"));
  const rows = [];
  for (const [pkgPath, meta] of Object.entries(lock.packages ?? {})) {
    if (!pkgPath) continue;
    const name = pkgPath.split("node_modules/").pop();
    const dir = join(root, pkgPath);
    const files = listLicenseFiles(dir);
    const texts = files.map((file) => ({
      name: relative(root, file),
      text: readFileSync(file, "utf8").trim(),
    }));
    rows.push({
      ecosystem: "npm",
      name,
      version: meta.version ?? "",
      license: meta.license ?? "UNKNOWN",
      shipped: !meta.dev,
      role: meta.dev ? "build" : "runtime",
      optional: Boolean(meta.optional),
      copyright: [...new Set(texts.flatMap((item) => copyrightLines(item.text)))],
      texts,
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return rows;
}

function collectCargo() {
  const raw = execFileSync(
    "cargo",
    [
      "metadata",
      "--format-version",
      "1",
      "--locked",
      "--manifest-path",
      join(root, "src-tauri", "Cargo.toml"),
    ],
    { encoding: "utf8", cwd: root, maxBuffer: 64 * 1024 * 1024 },
  );
  const meta = JSON.parse(raw);
  const rows = [];
  for (const pkg of meta.packages) {
    if (pkg.name === "tailremote-desktop") continue;
    const dir = dirname(pkg.manifest_path);
    const files = listLicenseFiles(dir);
    const texts = files.map((file) => ({
      name: file.split("/").pop(),
      text: readFileSync(file, "utf8").trim(),
    }));
    rows.push({
      ecosystem: "cargo",
      name: pkg.name,
      version: pkg.version,
      license: pkg.license || (pkg.license_file ? `see ${pkg.license_file}` : "UNKNOWN"),
      shipped: true,
      role: "runtime",
      optional: false,
      repository: pkg.repository || "",
      copyright: [...new Set(texts.flatMap((item) => copyrightLines(item.text)))],
      texts,
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return rows;
}

function uniqueTexts(packages) {
  const map = new Map();
  for (const pkg of packages) {
    for (const item of pkg.texts) {
      const key = hashText(item.text);
      if (!map.has(key)) {
        map.set(key, { id: key, text: item.text, usedBy: [] });
      }
      map.get(key).usedBy.push(`${pkg.name} ${pkg.version}`);
    }
  }
  return [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function mdEscape(value) {
  return String(value).replace(/\|/g, "\\|");
}

function htmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function crateSource(pkg) {
  return `https://crates.io/crates/${pkg.name}/${pkg.version}`;
}

function renderMarkdown(projectLicense, npm, cargo) {
  const shippedNpm = npm.filter((pkg) => pkg.shipped);
  const buildNpm = npm.filter((pkg) => !pkg.shipped);
  const mpl = cargo.filter((pkg) => MPL_CRATES.includes(pkg.name));
  const texts = uniqueTexts([...shippedNpm, ...cargo]);
  const missing = [...npm, ...cargo].filter((pkg) => pkg.license === "UNKNOWN");

  const lines = [];
  lines.push("# Licenses");
  lines.push("");
  lines.push("This document declares the license of TailRemote Desktop and the open-source");
  lines.push("components it depends on. It is generated from `package-lock.json` and");
  lines.push("`src-tauri/Cargo.lock` by `scripts/generate-licenses.mjs`.");
  lines.push("");
  lines.push("## TailRemote Desktop");
  lines.push("");
  lines.push("TailRemote Desktop is licensed under the MIT License.");
  lines.push("");
  lines.push("```");
  lines.push(projectLicense.trim());
  lines.push("```");
  lines.push("");
  lines.push("Source code: https://github.com/niuhf0452/tailremote-desktop");
  lines.push("");
  lines.push("## Relationship to TailRemote");
  lines.push("");
  lines.push("This application is an independent LAN viewer. It loads the host web UI over");
  lines.push("the network and does not vendor TailRemote source. TailRemote itself is");
  lines.push("licensed under AGPL-3.0.");
  lines.push("");
  lines.push("## Distributed npm packages");
  lines.push("");
  lines.push("| Package | Version | License |");
  lines.push("| --- | --- | --- |");
  for (const pkg of shippedNpm) {
    lines.push(`| ${mdEscape(pkg.name)} | ${mdEscape(pkg.version)} | ${mdEscape(pkg.license)} |`);
  }
  lines.push("");
  lines.push("## Distributed Rust crates");
  lines.push("");
  lines.push("`Cargo.lock` includes crates for macOS, Windows, and Linux. A given installer");
  lines.push("links the subset needed for that platform.");
  lines.push("");
  lines.push("| Crate | Version | License | Source |");
  lines.push("| --- | --- | --- | --- |");
  for (const pkg of cargo) {
    lines.push(
      `| ${mdEscape(pkg.name)} | ${mdEscape(pkg.version)} | ${mdEscape(pkg.license)} | ${crateSource(pkg)} |`,
    );
  }
  lines.push("");
  lines.push("## MPL-2.0 source offer");
  lines.push("");
  lines.push("The following crates are licensed under MPL-2.0 and may be linked into the");
  lines.push("application binary. This project uses them unmodified. Corresponding source");
  lines.push("code is available from crates.io at the versions listed below:");
  lines.push("");
  for (const pkg of mpl) {
    lines.push(`- ${pkg.name} ${pkg.version}: ${crateSource(pkg)}`);
  }
  lines.push("");
  lines.push("## Build-time npm packages");
  lines.push("");
  lines.push("These packages are used to develop and build the frontend. They are not");
  lines.push("shipped inside the application bundle.");
  lines.push("");
  lines.push("| Package | Version | License |");
  lines.push("| --- | --- | --- |");
  for (const pkg of buildNpm) {
    lines.push(`| ${mdEscape(pkg.name)} | ${mdEscape(pkg.version)} | ${mdEscape(pkg.license)} |`);
  }
  lines.push("");
  lines.push("## System components");
  lines.push("");
  lines.push("| Component | Platform | License | How it is used |");
  lines.push("| --- | --- | --- | --- |");
  lines.push("| WKWebView | macOS | Apple system framework | Provided by the operating system |");
  lines.push("| WebView2 Runtime | Windows | Microsoft software license | Installed separately by Microsoft |");
  lines.push("| WebView2 SDK / loader | Windows | Microsoft BSD-style license | Used by the Windows build; retain the notice below if the loader is redistributed |");
  lines.push("| GTK 3 | Linux | LGPL-2.1-or-later | Dynamically linked from the system |");
  lines.push("| WebKitGTK 4.1 | Linux | LGPL-2.1-or-later and BSD | Dynamically linked from the system |");
  lines.push("");
  lines.push("Linux packages continue to use the distribution GTK and WebKitGTK libraries.");
  lines.push("Those libraries are not bundled or modified by this project.");
  lines.push("");
  lines.push("## Copyright notices");
  lines.push("");
  for (const pkg of [...shippedNpm, ...cargo]) {
    if (!pkg.copyright.length) continue;
    lines.push(`### ${pkg.name} ${pkg.version}`);
    lines.push("");
    for (const line of pkg.copyright) lines.push(`- ${line}`);
    lines.push("");
  }
  lines.push("## License texts");
  lines.push("");
  lines.push("The following texts were copied from the corresponding packages. Identical");
  lines.push("texts are listed once.");
  lines.push("");
  for (const item of texts) {
    lines.push(`### Text ${item.id}`);
    lines.push("");
    lines.push(`Used by: ${item.usedBy.join(", ")}`);
    lines.push("");
    lines.push("```");
    lines.push(item.text);
    lines.push("```");
    lines.push("");
  }
  lines.push("### Canonical MPL-2.0 notice");
  lines.push("");
  lines.push("```");
  lines.push(CANONICAL["MPL-2.0"]);
  lines.push("```");
  lines.push("");
  lines.push("### Canonical Unicode-3.0 notice");
  lines.push("");
  lines.push("```");
  lines.push(CANONICAL["Unicode-3.0"]);
  lines.push("```");
  lines.push("");
  lines.push("### Microsoft Edge WebView2 SDK");
  lines.push("");
  lines.push("```");
  lines.push(CANONICAL.WebView2);
  lines.push("```");
  lines.push("");
  if (missing.length) {
    lines.push("## Packages missing a declared license");
    lines.push("");
    for (const pkg of missing) {
      lines.push(`- ${pkg.ecosystem} ${pkg.name} ${pkg.version}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function renderHtml(projectLicense, npm, cargo) {
  const shippedNpm = npm.filter((pkg) => pkg.shipped);
  const buildNpm = npm.filter((pkg) => !pkg.shipped);
  const mpl = cargo.filter((pkg) => MPL_CRATES.includes(pkg.name));
  const texts = uniqueTexts([...shippedNpm, ...cargo]);

  const npmRows = shippedNpm
    .map(
      (pkg) =>
        `<tr><td>${htmlEscape(pkg.name)}</td><td>${htmlEscape(pkg.version)}</td><td>${htmlEscape(pkg.license)}</td></tr>`,
    )
    .join("\n");
  const cargoRows = cargo
    .map(
      (pkg) =>
        `<tr><td>${htmlEscape(pkg.name)}</td><td>${htmlEscape(pkg.version)}</td><td>${htmlEscape(pkg.license)}</td><td>${htmlEscape(crateSource(pkg))}</td></tr>`,
    )
    .join("\n");
  const buildRows = buildNpm
    .map(
      (pkg) =>
        `<tr><td>${htmlEscape(pkg.name)}</td><td>${htmlEscape(pkg.version)}</td><td>${htmlEscape(pkg.license)}</td></tr>`,
    )
    .join("\n");
  const mplItems = mpl
    .map(
      (pkg) =>
        `<li>${htmlEscape(pkg.name)} ${htmlEscape(pkg.version)}: ${htmlEscape(crateSource(pkg))}</li>`,
    )
    .join("\n");
  const copyrightBlocks = [...shippedNpm, ...cargo]
    .filter((pkg) => pkg.copyright.length)
    .map((pkg) => {
      const items = pkg.copyright.map((line) => `<li>${htmlEscape(line)}</li>`).join("");
      return `<h3>${htmlEscape(pkg.name)} ${htmlEscape(pkg.version)}</h3><ul>${items}</ul>`;
    })
    .join("\n");
  const textBlocks = texts
    .map(
      (item) =>
        `<h3>Text ${htmlEscape(item.id)}</h3><p class="used">Used by: ${htmlEscape(item.usedBy.join(", "))}</p><pre>${htmlEscape(item.text)}</pre>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Licenses · TailRemote Desktop</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #101114;
        --bg-elev: #181a1f;
        --line: #2a2d34;
        --text: #f3f4f6;
        --muted: #9aa0ab;
        --accent: #c8f542;
        font-family: "SF Pro Text", "Segoe UI", system-ui, sans-serif;
        font-size: 15px;
        line-height: 1.45;
        color: var(--text);
        background: var(--bg);
      }
      * { box-sizing: border-box; }
      html, body { margin: 0; min-height: 100%; background: var(--bg); }
      main { width: min(860px, calc(100% - 48px)); margin: 0 auto; padding: 40px 0 64px; }
      a { color: var(--accent); }
      h1, h2, h3 { letter-spacing: -0.03em; }
      h1 { margin: 12px 0 8px; font-size: 28px; font-weight: 560; }
      h2 { margin: 32px 0 10px; font-size: 16px; }
      h3 { margin: 20px 0 8px; font-size: 14px; color: var(--muted); }
      p, li { color: var(--muted); }
      .back { display: inline-block; margin-bottom: 8px; }
      table { width: 100%; border-collapse: collapse; background: var(--bg-elev); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
      th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; font-size: 13px; }
      th { color: var(--muted); font-weight: 600; }
      pre { white-space: pre-wrap; word-break: break-word; background: var(--bg-elev); border: 1px solid var(--line); border-radius: 12px; padding: 14px; color: var(--text); font-size: 12px; }
      .used { font-size: 12px; }
    </style>
  </head>
  <body>
    <main>
      <a class="back" href="./index.html">← TailRemote Desktop</a>
      <h1>Licenses</h1>
      <p>This page declares the license of TailRemote Desktop and the open-source components it depends on. The same information is stored in <code>THIRD_PARTY_LICENSES.md</code>.</p>

      <h2>TailRemote Desktop</h2>
      <p>TailRemote Desktop is licensed under the MIT License.</p>
      <pre>${htmlEscape(projectLicense.trim())}</pre>
      <p>Source code: <a id="repo-link" href="https://github.com/niuhf0452/tailremote-desktop">https://github.com/niuhf0452/tailremote-desktop</a></p>

      <h2>Relationship to TailRemote</h2>
      <p>This application is an independent LAN viewer. It loads the host web UI over the network and does not vendor TailRemote source. TailRemote itself is licensed under AGPL-3.0.</p>

      <h2>Distributed npm packages</h2>
      <table>
        <thead><tr><th>Package</th><th>Version</th><th>License</th></tr></thead>
        <tbody>
${npmRows}
        </tbody>
      </table>

      <h2>Distributed Rust crates</h2>
      <p><code>Cargo.lock</code> includes crates for macOS, Windows, and Linux. A given installer links the subset needed for that platform.</p>
      <table>
        <thead><tr><th>Crate</th><th>Version</th><th>License</th><th>Source</th></tr></thead>
        <tbody>
${cargoRows}
        </tbody>
      </table>

      <h2>MPL-2.0 source offer</h2>
      <p>The following crates are licensed under MPL-2.0 and may be linked into the application binary. This project uses them unmodified. Corresponding source code is available from crates.io:</p>
      <ul>
${mplItems}
      </ul>

      <h2>Build-time npm packages</h2>
      <p>These packages are used to develop and build the frontend. They are not shipped inside the application bundle.</p>
      <table>
        <thead><tr><th>Package</th><th>Version</th><th>License</th></tr></thead>
        <tbody>
${buildRows}
        </tbody>
      </table>

      <h2>System components</h2>
      <table>
        <thead><tr><th>Component</th><th>Platform</th><th>License</th><th>How it is used</th></tr></thead>
        <tbody>
          <tr><td>WKWebView</td><td>macOS</td><td>Apple system framework</td><td>Provided by the operating system</td></tr>
          <tr><td>WebView2 Runtime</td><td>Windows</td><td>Microsoft software license</td><td>Installed separately by Microsoft</td></tr>
          <tr><td>WebView2 SDK / loader</td><td>Windows</td><td>Microsoft BSD-style license</td><td>Used by the Windows build; retain the notice below if the loader is redistributed</td></tr>
          <tr><td>GTK 3</td><td>Linux</td><td>LGPL-2.1-or-later</td><td>Dynamically linked from the system</td></tr>
          <tr><td>WebKitGTK 4.1</td><td>Linux</td><td>LGPL-2.1-or-later and BSD</td><td>Dynamically linked from the system</td></tr>
        </tbody>
      </table>
      <p>Linux packages continue to use the distribution GTK and WebKitGTK libraries. Those libraries are not bundled or modified by this project.</p>

      <h2>Copyright notices</h2>
${copyrightBlocks}

      <h2>License texts</h2>
      <p>The following texts were copied from the corresponding packages. Identical texts are listed once.</p>
${textBlocks}

      <h3>Canonical MPL-2.0 notice</h3>
      <pre>${htmlEscape(CANONICAL["MPL-2.0"])}</pre>
      <h3>Canonical Unicode-3.0 notice</h3>
      <pre>${htmlEscape(CANONICAL["Unicode-3.0"])}</pre>
      <h3>Microsoft Edge WebView2 SDK</h3>
      <pre>${htmlEscape(CANONICAL.WebView2)}</pre>
    </main>
    <script>
      const repo = document.getElementById("repo-link");
      repo?.addEventListener("click", (event) => {
        if (!("__TAURI_INTERNALS__" in window)) return;
        event.preventDefault();
        window.__TAURI_INTERNALS__.invoke("open_repo").catch(() => {});
      });
    </script>
  </body>
</html>
`;
}

function writeOrCheck(path, contents) {
  if (check) {
    if (!existsSync(path) || readFileSync(path, "utf8") !== contents) {
      console.error(`${relative(root, path)} is missing or out of date. Run npm run licenses.`);
      process.exitCode = 1;
    }
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
  console.log(`wrote ${relative(root, path)}`);
}

const projectLicense = readFileSync(join(root, "LICENSE"), "utf8");
const npm = collectNpm();
const cargo = collectCargo();
writeOrCheck(mdPath, renderMarkdown(projectLicense, npm, cargo));
writeOrCheck(htmlPath, renderHtml(projectLicense, npm, cargo));
if (check && !process.exitCode) {
  console.log("license documents are up to date");
}
