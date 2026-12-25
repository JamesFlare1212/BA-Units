import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '../BA-icons');
const hashes = {};
function read(file) {
  const text = readFileSync(resolve(root, file), 'utf8').replaceAll('\r\n', '\n');
  hashes[file] = createHash('sha256').update(text).digest('hex');
  return JSON.parse(text);
}

const pkg = read('package.json');
if (pkg.name !== '@ba/unit-icons') throw new Error('Expected a BA-icons checkout');
const { names, copies } = read('icons.json');
const metadata = read('metadata/icons.json');
const primary = new Set(Object.values(names));
const models = {};
for (const [copy, original] of Object.entries(copies)) {
  if (!primary.has(original) || primary.has(copy)) throw new Error('Invalid icon copy ' + copy);
  const group = models[original] ??= {};
  for (const name of [original, copy]) {
    const { label, aliases = [] } = metadata[name];
    group[name] = [label, ...aliases];
  }
}

const internalNames = {};
for (const [name, labels] of Object.entries(read('metadata/models.json'))) {
  if (!Object.hasOwn(copies, name)) throw new Error('Unknown icon model ' + name);
  for (const label of labels) {
    const key = copies[name] + '/' + label.trim();
    if (!label.trim() || Object.hasOwn(internalNames, key)) throw new Error('Invalid model mapping ' + key);
    internalNames[key] = name;
  }
}

const catalog = { package: pkg.name, version: pkg.version, hashes, names, models, internalNames };
writeFileSync(new URL('../raw/ba-icons.json', import.meta.url), JSON.stringify(catalog, null, 2) + '\n');
