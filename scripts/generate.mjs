import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, readVerified, sha256 } from './compile.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const raw = join(root, 'raw', 'versions');
const dist = resolve(root, 'dist');
const check = process.argv.includes('--check');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const archive = read(join(raw, 'index.json'));
const iconIndex = resolve(raw, archive.icons.path);
const sources = readVerified(iconIndex, archive.icons.sha256).versions;
const icons = read(join(root, 'raw', 'ba-icons.json'));
const json = value => JSON.stringify(value) + '\n';
const outputs = new Map();
const versions = [];
const builds = {};
const channels = { public: [], openbeta: [] };
const { aliases } = archive;
const entries = [...archive.versions];
const archived = new Set(entries.map(entry => entry.version));

for (const folder of readdirSync(raw, { withFileTypes: true })) {
  if (!folder.isDirectory() || archived.has(folder.name)) continue;
  const version = folder.name;
  const source = join(raw, version);
  const files = read(join(source, 'hashes.json'));
  const release = read(join(source, 'release.json'));
  const observations = files['observed-loadouts.json']
    ? read(join(source, 'observed-loadouts.json')).loadouts.length : 0;
  entries.push({
    version, kind: 'snapshot', steamBuildId: release.steamBuildId, releaseDate: release.releaseDate,
    channel: release.channel ?? 'public', observations, files,
  });
}
entries.sort((a, b) => a.releaseDate < b.releaseDate ? -1 : a.releaseDate > b.releaseDate ? 1 : a.steamBuildId - b.steamBuildId);
for (const entry of entries) {
  const { version, steamBuildId: buildId, channel, releaseDate } = entry;
  if (!/^\d+\.\d+\.\d+[.\w-]*$/.test(version) || !Object.hasOwn(channels, channel) ||
      !Number.isSafeInteger(buildId) || Object.hasOwn(builds, buildId) || outputs.has('data/' + version + '.json')) {
    throw new Error('Invalid or duplicate release ' + version);
  }
  const source = sources.find(item => item.version === version);
  const iconSource = source && source.counts.matched < source.counts.references
    ? readVerified(join(dirname(iconIndex), source.path), source.sha256) : undefined;
  const data = compile(raw, entry, icons, iconSource);
  const content = json(data);
  const path = version + '.json';
  outputs.set('data/' + path, content);
  builds[buildId] = version;
  channels[channel].push(version);
  versions.push({ version, buildId, releaseDate, channel, manifestId: data.manifestId, path, sha256: sha256(content) });
}

const latest = channels.public.at(-1);
if (!latest || Object.entries(aliases).some(([k, v]) => outputs.has('data/' + k + '.json') || !outputs.has('data/' + v + '.json'))) {
  throw new Error('Invalid latest version or alias');
}
const metadata = { schemaVersion: 1, latest, builds, aliases, channels, versions, iconCatalog: icons.version };
outputs.set('data/index.json', json(metadata));

const names = new Set([...Object.values(icons.names), ...Object.values(icons.models).flatMap(Object.keys)]);
const union = items => items.map(s => JSON.stringify(s)).join(' | ');
const declarations = `import type { VersionData, VersionInfo } from './types.js';
export type IconName = ${union([...names].sort())};
export type GameVersion = ${union(versions.map(v => v.version))};
export declare const manifest: {
  readonly latest: GameVersion;
  readonly versions: readonly VersionInfo[];
  readonly aliases: Readonly<Record<string, GameVersion>>;
  readonly builds: Readonly<Record<string, GameVersion>>;
  readonly iconCatalog: string;
};
export declare const loaders: Record<GameVersion, () => Promise<VersionData>>;
`;
outputs.set('generated/registry.d.ts', declarations);
for (const format of ['esm', 'cjs']) {
  const esm = format === 'esm';
  const prefix = esm ? 'export const ' : 'exports.';
  const loaders = versions.map(({ version, path }) => {
    const url = JSON.stringify('../data/' + path);
    const load = esm ? `import(${url}, { with: { type: 'json' } }).then(m => m.default)` : `Promise.resolve().then(() => require(${url}))`;
    return `  "${version}": () => ${load}`;
  });
  outputs.set(format + '/registry.js', `${prefix}manifest = ${JSON.stringify(metadata)};
${prefix}loaders = {
${loaders.join(',\n')}
};
`);
  outputs.set(format + '/registry.d.ts', declarations);
  outputs.set(format + '/package.json', json({ type: esm ? 'module' : 'commonjs' }));
}

for (const [name, content] of outputs) {
  const path = join(dist, name);
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== content) throw new Error('Stale output: ' + name);
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}
for (const file of readdirSync(join(dist, 'data'))) {
  if (!outputs.has('data/' + file)) throw new Error('Unexpected generated file in dist/data: ' + file);
}
console.log(`${check ? 'Verified' : 'Compiled'} ${versions.length} versions, BA-icons ${icons.version}`);
