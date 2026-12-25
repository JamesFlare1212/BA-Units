"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createVersionResolver = createVersionResolver;
const registry_js_1 = require("./registry.js");
function parse(version) {
    const match = /^(\d+\.\d+(?:\.\d+){0,3})(?:\.(p|rc\d+|pte(?:vld\d+|stage\d+_\d+)?))?$/i.exec(version);
    if (!match)
        return;
    const parts = match[1].split('.').map(Number);
    const suffix = match[2]?.toLowerCase() ?? '';
    const beta = suffix.startsWith('pte');
    if ((parts.length === 2 && suffix) || (parts.length === 5 && !beta))
        return;
    const suffixNumbers = suffix.match(/\d+/g)?.map(Number) ?? [];
    if (![...parts, ...suffixNumbers].every(Number.isSafeInteger))
        return;
    if (parts.length === 2)
        parts.push(Infinity);
    while (parts.length < 5)
        parts.push(0);
    parts.push(suffix.startsWith('rc') ? -1 : suffix === 'p' ? 1 : 0, ...suffixNumbers);
    return { channel: beta ? 'openbeta' : 'public', parts };
}
function compare(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const left = a[i] ?? -1, right = b[i] ?? -1;
        if (left !== right)
            return left - right;
    }
    return 0;
}
function sameSeries(a, b) {
    return a[0] === b[0] && a[1] === b[1];
}
function preferNext(target, previous, next, tieBreak) {
    const index = next.findIndex((part, i) => part !== previous[i]);
    const value = target[index] ?? -1;
    const newerDistance = next[index] - value;
    const olderDistance = value - (previous[index] ?? -1);
    if (newerDistance !== olderDistance)
        return newerDistance < olderDistance;
    return !sameSeries(previous, next) && tieBreak === 'newer';
}
function createVersionResolver(available) {
    const exact = new Map(available.map(info => [info.version, info]));
    const builds = new Map(available.map(info => [String(info.buildId), info]));
    const latest = available.filter(info => info.channel === 'public')
        .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.buildId - b.buildId).at(-1);
    if (latest)
        exact.set('latest', latest);
    const candidates = available.flatMap(info => {
        const key = parse(info.version);
        return key ? [{ info, parts: key.parts }] : [];
    }).sort((a, b) => compare(a.parts, b.parts));
    return function resolveVersion(selector = 'latest', { strategy = 'nearest', crossSeriesTieBreak = 'newer', sameSeriesOnly = false } = {}) {
        if (strategy !== 'nearest' && strategy !== 'previous' && strategy !== 'exact') {
            throw new RangeError('Unknown version strategy: ' + strategy);
        }
        if (crossSeriesTieBreak !== 'newer' && crossSeriesTieBreak !== 'older') {
            throw new RangeError('Unknown cross-series tie break: ' + crossSeriesTieBreak);
        }
        if (typeof sameSeriesOnly !== 'boolean')
            throw new TypeError('sameSeriesOnly must be a boolean');
        if (typeof selector !== 'string' && !Number.isSafeInteger(selector)) {
            throw new RangeError('Expected a version string or integer Steam build ID');
        }
        const key = String(selector);
        const version = Object.hasOwn(registry_js_1.manifest.aliases, key) ? registry_js_1.manifest.aliases[key] : key;
        const direct = builds.get(key) ?? exact.get(version);
        if (direct) {
            return { ...direct, requestedVersion: direct.version, fallback: false, sameSeries: true, direction: 'exact' };
        }
        const target = strategy !== 'exact' && typeof selector === 'string' ? parse(version) : undefined;
        if (target) {
            let previous, next;
            for (const candidate of candidates) {
                if (candidate.info.channel !== target.channel)
                    continue;
                if (sameSeriesOnly && !sameSeries(candidate.parts, target.parts))
                    continue;
                if (compare(candidate.parts, target.parts) <= 0)
                    previous = candidate;
                else {
                    next = candidate;
                    break;
                }
            }
            const useNext = strategy === 'nearest' && next &&
                (!previous || preferNext(target.parts, previous.parts, next.parts, crossSeriesTieBreak));
            const chosen = useNext ? next : previous;
            if (chosen) {
                return {
                    ...chosen.info, requestedVersion: version, fallback: true, direction: useNext ? 'newer' : 'older',
                    sameSeries: sameSeries(chosen.parts, target.parts),
                };
            }
        }
        throw new RangeError('Unknown Broken Arrow version or build: ' + key);
    };
}
