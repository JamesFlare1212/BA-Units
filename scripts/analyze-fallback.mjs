import { loadVersion, versions } from '@ba/units/core';
import { createVersionResolver } from '../dist/esm/versions.js';

const releases = versions.filter(v => v.channel === 'public');
const series = v => v.version.split('.').slice(0, 2).join('.');
const cases = [
  { name: 'nearest', options: { strategy: 'nearest' } },
  { name: 'previous', options: { strategy: 'previous' } },
  { name: 'missingSeriesOlder', omitSeries: true, options: { crossSeriesTieBreak: 'older' } },
  { name: 'missingSeries', omitSeries: true, options: {} },
];
const metrics = ['armoryBaseCost', 'optionCost', 'ammoSupply', 'replayPrice', 'replaySupply'];
const percent = (value, total) => total ? Number((100 * value / total).toFixed(2)) : null;

function sameSlot(option, other) {
  return other?.unitId === option.unitId && other.slotId === option.slotId;
}

function compare(source, candidate) {
  const counts = Object.fromEntries(metrics.map(metric => [metric, { total: 0, matched: 0, unavailable: 0 }]));
  function record(metric, actual, expected) {
    const count = counts[metric];
    count.total++;
    if (actual == null) count.unavailable++;
    else if (actual === expected) count.matched++;
  }
  for (const unit of Object.values(source.units)) {
    if (!unit.inArmory) continue;
    const other = candidate?.getUnit(unit.id);
    record('armoryBaseCost', other?.inArmory ? other.baseCost : null, unit.baseCost);
  }
  for (const option of Object.values(source.options)) {
    if (option.unitId == null) continue;
    const other = candidate?.getOption(option.id);
    record('optionCost', sameSlot(option, other) ? other.cost : null, option.cost);
  }
  for (const ammo of Object.values(source.ammunition)) {
    const other = candidate?.getAmmunition(ammo.id);
    record('ammoSupply', other && other.supplyCost === ammo.supplyCost && other.resupplyTime === ammo.resupplyTime, true);
  }
  for (const [id, prices] of Object.entries(source.observedPrices)) {
    const unitId = Number(id);
    for (const [signature, price] of Object.entries(prices)) {
      const options = signature ? signature.split(',').map(Number) : [];
      const original = source.getLoadout(unitId, options);
      const valid = candidate?.getUnit(unitId) && original.options.every(o => sameSlot(o, candidate.getOption(o.id)));
      const result = valid ? candidate.getLoadout(unitId, options) : null;
      record('replayPrice', result?.cost, price);
      if (original.fullSupplyCost != null) record('replaySupply', result?.fullSupplyCost, original.fullSupplyCost);
    }
  }
  counts.armoryBaseCost.extra = Object.values(candidate?.units ?? {})
    .filter(u => u.inArmory && !source.getUnit(u.id)?.inArmory).length;
  counts.optionCost.extra = Object.values(candidate?.options ?? {})
    .filter(o => o.unitId != null && !sameSlot(o, source.getOption(o.id))).length;
  counts.ammoSupply.extra = Object.values(candidate?.ammunition ?? {})
    .filter(a => !source.getAmmunition(a.id)).length;
  return counts;
}

const results = [];
for (const release of releases) {
  const source = await loadVersion(release.version, { strategy: 'exact' });
  for (const { name: scenario, omitSeries, options } of cases) {
    const available = releases.filter(v => omitSeries
      ? series(v) !== series(release)
      : v.version !== release.version);
    let match;
    try {
      match = createVersionResolver(available)(release.version, options);
    } catch (error) {
      if (!(error instanceof RangeError) || (available.length && options.strategy !== 'previous')) throw error;
    }
    if (match && !match.fallback) throw new Error('Held-out snapshot leaked into the candidate set');
    const candidate = match && await loadVersion(match.version, { strategy: 'exact' });
    results.push({
      scenario, requested: release.version, selected: match?.version ?? null,
      counts: compare(source, candidate),
    });
  }
}

for (const { name: scenario } of cases) {
  const rows = results.filter(row => row.scenario === scenario);
  const summary = {};
  for (const metric of metrics) {
    const sum = key => rows.reduce((n, row) => n + (row.counts[metric][key] ?? 0), 0);
    const total = sum('total'), matched = sum('matched'), unavailable = sum('unavailable');
    const extra = metric.startsWith('replay') ? null : sum('extra');
    summary[metric] = {
      total, matched, different: total - matched - unavailable, unavailable, extra,
      matchPercent: percent(matched, total),
      unionPercent: extra == null ? null : percent(matched, total + extra),
    };
  }
  console.log(scenario);
  console.table(summary);
}
const selections = releases.map(({ version }) => Object.fromEntries(
  results.filter(row => row.requested === version).map(row => [row.scenario, row])
));
console.table(selections.map(rows => ({
  version: rows.nearest.requested,
  ...Object.fromEntries(cases.map(({ name }) => [name, rows[name].selected])),
})));
console.log('Cross-series change in percentage points (newer tie break minus older)');
console.table(selections.filter(r => r.missingSeries.selected !== r.missingSeriesOlder.selected).map(rows => ({
  version: rows.nearest.requested,
  ...Object.fromEntries(metrics.map(metric => {
    const before = rows.missingSeriesOlder.counts[metric];
    const after = rows.missingSeries.counts[metric];
    return [metric, percent(after.matched - before.matched, after.total)];
  })),
})));
