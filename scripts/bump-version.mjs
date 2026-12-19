#!/usr/bin/env node
// Sync version across package.json, Cargo.toml, Cargo.lock, and tauri.conf.json.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const spec = process.argv[2] ?? "patch";

const pkgPath = path.join(root, "package.json");
const cargoPath = path.join(root, "src-tauri/Cargo.toml");
const tauriPath = path.join(root, "src-tauri/tauri.conf.json");

const current = JSON.parse(fs.readFileSync(pkgPath, "utf8")).version;
const next = nextVersion(current, spec);

if (next !== current) {
  execFileSync("npm", ["version", next, "--no-git-tag-version", "--allow-same-version"], {
    cwd: root,
    stdio: "inherit",
  });
}

let cargo = fs.readFileSync(cargoPath, "utf8");
const cargoNext = cargo.replace(/^version = "[^"]+"/m, `version = "${next}"`);
if (cargoNext === cargo && !cargo.includes(`version = "${next}"`)) {
  fail(`Could not update version in ${cargoPath}`);
}
fs.writeFileSync(cargoPath, cargoNext);

let tauri = fs.readFileSync(tauriPath, "utf8");
const tauriNext = tauri.replace(/("version"\s*:\s*")[^"]+(")/, `$1${next}$2`);
if (tauriNext === tauri && !tauri.includes(`"version": "${next}"`)) {
  fail(`Could not update version in ${tauriPath}`);
}
fs.writeFileSync(tauriPath, tauriNext);

const lockPath = path.join(root, "src-tauri/Cargo.lock");
if (fs.existsSync(lockPath)) {
  let lock = fs.readFileSync(lockPath, "utf8");
  const lockNext = lock.replace(
    /(name = "tailremote-desktop"\nversion = ")[^"]+(")/,
    `$1${next}$2`,
  );
  fs.writeFileSync(lockPath, lockNext);
}

process.stdout.write(`${next}\n`);

function nextVersion(version, bump) {
  if (bump === "current" || bump === "keep") {
    return version;
  }
  if (/^\d+\.\d+\.\d+$/.test(bump)) {
    return bump;
  }
  const parts = version.split(".").map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    fail(`Unsupported current version: ${version}`);
  }
  let [major, minor, patch] = parts;
  if (bump === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (bump === "minor") {
    minor += 1;
    patch = 0;
  } else if (bump === "patch" || bump === undefined) {
    patch += 1;
  } else {
    fail(`Unknown bump '${bump}'. Use patch, minor, major, current, or x.y.z`);
  }
  return `${major}.${minor}.${patch}`;
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
