import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UnitsProvider, useLoadout, useUnits } from '@ba/units';
import { createCatalog, latestVersion, loadVersion, resolveVersion, versions } from '@ba/units/core';
import { createVersionResolver } from '../dist/esm/versions.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const archive = read('raw/versions/index.json');
const archived = versions.filter(v => Object.hasOwn(archive.lookups, v.version));
const resolveArchived = createVersionResolver(archived);
const icons = read('raw/ba-icons.json');
const names = new Set([...Object.values(icons.names), ...Object.values(icons.models).flatMap(Object.keys)]);

test('version selectors, PTE separation, cache and direct JSON imports', async () => {
  assert.equal(latestVersion, versions.filter(v => v.channel === 'public').at(-1).version);
  assert.deepEqual(resolveVersion('latest', { strategy: 'exact' }), resolveVersion(latestVersion));
  assert.equal(await loadVersion('latest'), await loadVersion());
  assert.equal(resolveVersion(27097349).channel, 'openbeta');
  assert.equal(resolveVersion('27097349').version, '1.2.2.1.3.PTEVLD3');
  assert.equal(resolveVersion('1.08').version, '1.0.8.rc2');
  assert.equal(await loadVersion('1.0.7'), await loadVersion(18917578));
  await assert.rejects(loadVersion('9.99.99', { strategy: 'exact' }), RangeError);
  assert.throws(() => resolveVersion('constructor'), RangeError);
  const require = createRequire(import.meta.url);
  const data = require('@ba/units/data/1.5.0.2.json');
  const cjs = await require('@ba/units/core').loadVersion(27569374);
  assert.deepEqual(createCatalog(data).getUnit(11), cjs.getUnit(11));
  assert.equal(cjs.getLoadout(11).buildId, data.buildId);
  assert.throws(() => createCatalog({ ...data, buildId: 27097349 }), /Steam build/);
  assert.throws(() => createCatalog({ ...data, releaseDate: '2025-06-18' }), /Steam build/);
  assert.equal(cjs.getUnit('constructor'), undefined);
  assert.deepEqual(cjs.getWeaponAmmo(11, 'constructor'), []);
  assert.throws(() => cjs.getLoadout('__proto__'), RangeError);
});

test('nearest compares numeric segments within a series and breaks ties towards older snapshots', () => {
  for (const [requested, expected, sameSeries, direction] of [
    ['1.0.12.2', '1.0.8.rc2', true, 'older'],
    ['1.0.8.rc1', '1.0.8.rc2', true, 'newer'],
    ['1.1.0', '1.1.0.2', true, 'newer'],
    ['1.2', '1.2.2.1', true, 'older'],
    ['1.2.0.10', '1.2.0.3', true, 'older'],
    ['1.2.2.10', '1.2.2.1', true, 'older'],
    ['1.5.0.99', '1.5.0.2', true, 'older'],
  ]) {
    const match = resolveArchived(requested);
    assert.equal(match.requestedVersion, requested);
    assert.equal(match.version, expected);
    assert.equal(match.fallback, true);
    assert.equal(match.sameSeries, sameSeries);
    assert.equal(match.direction, direction);
  }
  const heldOut = createVersionResolver(archived.filter(v => v.version !== '1.2.0.1').reverse());
  assert.equal(heldOut('1.2.0.1').version, '1.2.0');
  assert.equal(resolveArchived('1.1.0', { strategy: 'previous' }).version, '1.0.8.rc2');
  assert.throws(() => resolveArchived('1.0.6.p', { strategy: 'previous' }), RangeError);
  assert.throws(() => resolveArchived('1.0.12', { strategy: 'exact' }), RangeError);
});

test('cross-series ties prefer the next launch but respect version distance and explicit restrictions', () => {
  const resolve = resolveArchived;
  const match = resolve('1.4.0');
  assert.equal(match.version, '1.5.0');
  assert.equal(match.sameSeries, false);
  assert.equal(match.direction, 'newer');
  assert.equal(match.fallback, true);
  assert.equal(resolve('1.4.0', { crossSeriesTieBreak: 'older' }).version, '1.3.0.1');
  assert.equal(resolve('1.4.0', { strategy: 'previous' }).version, '1.3.0.1');
  assert.throws(() => resolve('1.4.0', { strategy: 'exact' }), RangeError);
  const widerGap = createVersionResolver(archived.filter(v => !/^1\.[34]\./.test(v.version)));
  assert.equal(widerGap('1.3.0').version, '1.2.2.1');
  assert.equal(widerGap('1.4.0', { crossSeriesTieBreak: 'older' }).version, '1.5.0');
});

test('same-series limits and subset defaults cannot resolve outside the requested scope', async () => {
  const limited = { sameSeriesOnly: true };
  assert.equal(resolveArchived('1.0.12', limited).version, '1.0.8.rc2');
  assert.throws(() => resolveArchived('1.4.0', limited), RangeError);
  assert.throws(() => resolveArchived('1.1.0', { ...limited, strategy: 'previous' }), RangeError);
  assert.throws(() => resolveArchived('1.1.0.2.PTEStage3_12', limited), RangeError);
  await assert.rejects(loadVersion('9.99.99', limited), RangeError);
  const subset = createVersionResolver(archived.filter(v => v.version === '1.0.7.p' || v.version === '1.5.0'));
  assert.equal(subset().version, '1.5.0');
  assert.deepEqual(subset('latest', { ...limited, strategy: 'previous' }), subset());
  assert.equal(subset('1.08').version, '1.0.7.p');
  assert.throws(() => subset(27569374), RangeError);
  const betaOnly = createVersionResolver(versions.filter(v => v.channel === 'openbeta'));
  assert.throws(() => betaOnly(), RangeError);
  assert.throws(() => betaOnly('latest'), RangeError);
  assert.equal(betaOnly(27097349).channel, 'openbeta');
});

test('fallback keeps PTE separate and never guesses a Steam build or an invalid selector', () => {
  const beta = resolveArchived('1.2.2.1.2.PTEVLD2');
  assert.equal(beta.channel, 'openbeta');
  assert.equal(beta.version, '1.2.2.1.3.PTEVLD3');
  assert.equal(beta.fallback, true);
  assert.equal(resolveVersion('1.2.2.2').channel, 'public');
  const publicOnly = createVersionResolver(versions.filter(v => v.channel === 'public'));
  assert.throws(() => publicOnly('1.1.0.2.PTEStage3_12'), RangeError);
  for (const key of [27097349, '1.08', '1.0.7', '1.5.0.2', undefined]) {
    const match = resolveVersion(key, { strategy: 'exact' });
    assert.equal(match.fallback, false);
    assert.equal(match.direction, 'exact');
  }
  for (const key of [99999999, 1.08, ['1.5.0'], '27569375', '1.bad', '1.2.0.notes', '1.3..1', '', '1.2.9007199254740992']) {
    assert.throws(() => resolveVersion(key), RangeError);
  }
});

test('fallback metadata stays local to the request, loadout and React tree', async () => {
  const [first, second, exact] = await Promise.all([
    loadVersion('1.0.8.rc2000'), loadVersion('1.0.8.rc2001'), loadVersion('1.0.8.rc2'),
  ]);
  assert.equal(first.units, exact.units);
  assert.equal(second.units, exact.units);
  assert.equal(first.requestedVersion, '1.0.8.rc2000');
  assert.equal(second.requestedVersion, '1.0.8.rc2001');
  assert.equal(exact.fallback, false);
  assert.equal(exact, await loadVersion('1.08'));
  assert.equal(exact.getLoadout(86, [166]).fallback, false);
  const row = first.getLoadout(86, [166]);
  assert.equal(row.fallback, true);
  assert.equal(row.requestedVersion, '1.0.8.rc2000');
  assert.equal(row.version, '1.0.8.rc2');
  assert.equal(row.buildId, 19180043);
  assert.equal(row.weapons[1].weapon.name, 'Hellfire');
  await assert.rejects(loadVersion('1.0.8.rc2001', { strategy: 'exact' }), RangeError);
  const data = read('dist/data/1.0.8.rc2.json');
  assert.equal(createCatalog(data, '1.0.8.rc2000').fallback, true);
  assert.throws(() => createCatalog(data, '1.4.0'), /Steam build/);
  function Status() {
    const catalog = useUnits();
    const selected = useLoadout(86, [166]);
    return catalog.fallback && selected.fallback ? selected.requestedVersion + ' / ' + catalog.version : 'exact';
  }
  const render = catalog => renderToStaticMarkup(createElement(UnitsProvider, { catalog }, createElement(Status)));
  assert.equal(render(first), '1.0.8.rc2000 / 1.0.8.rc2');
  assert.equal(render(exact), 'exact');
});

test('independent compilation preserves archived associations, repeated ammo rows and replay prices', async () => {
  for (const entry of archive.versions) {
    const version = entry.version;
    const d = await loadVersion(version);
    const old = read('raw/versions/' + archive.lookups[version]);
    assert.deepEqual(Object.keys(d.units), Object.keys(old.units));
    assert.deepEqual(Object.keys(d.options), Object.keys(old.options));
    for (const unit of Object.values(d.units)) {
      const original = old.units[unit.id];
      assert.deepEqual(unit.slotIds, original.ModificationIds);
      assert.deepEqual(unit.turretIds, original.TurretIds);
      assert.deepEqual(Object.keys(unit.ammoByWeapon), Object.keys(original.WeaponAmmunitions));
      for (const [id, rows] of Object.entries(original.WeaponAmmunitions)) {
        const ammo = d.getWeaponAmmo(unit.id, Number(id));
        assert.deepEqual(ammo.map(r => [r.id, r.ammunition.id, r.quantity, r.fullSupplyCost]),
          rows.map(r => [r.Id, r.AmmunitionId, r.Quantity, r.FullSupplyCost]));
      }
    }
    for (const slot of Object.values(d.slots)) {
      assert.deepEqual(slot.optionIds, old.modifications[slot.id].OptionIds);
    }
    for (const option of Object.values(d.options)) {
      assert.equal(option.unitId, old.options[option.id].UnitId);
      assert.deepEqual(option.weaponIds, old.options[option.id].WeaponIds);
    }
    assert.deepEqual(d.observedPrices, old.observedLoadouts);
    for (const [id, prices] of Object.entries(old.observedLoadouts)) {
      for (const [signature, price] of Object.entries(prices)) {
        const ids = signature ? signature.split(',').map(Number).reverse() : [];
        const loadout = d.getLoadout(Number(id), ids);
        assert.equal(loadout.observedCost, price);
        assert.equal(loadout.cost, price);
      }
    }
  }
});

test('all release digests and hand-drawn icon references are valid', async () => {
  for (const info of versions) {
    const bytes = readFileSync(new URL('../dist/data/' + info.path, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), info.sha256);
    const d = await loadVersion(info.buildId);
    assert.equal(d.version, info.version);
    for (const group of [d.units, d.options, d.weapons, d.ammunition, d.countries]) {
      for (const row of Object.values(group)) {
        for (const ref of [row.icon, row.unitIcon]) {
          if (!ref) continue;
          assert.ok(names.has(ref.name));
          const primary = icons.names[ref.key];
          assert.ok(primary === ref.name || icons.models[primary]?.[ref.name]);
        }
      }
    }
  }
});

test('loadout images follow replacement and override, independent of option art', async () => {
  const d = await loadVersion('1.5.0.2');
  const dragoon = d.getLoadout(22, [1894, 15]);
  assert.equal(dragoon.name, 'M1296 Dragoon Trophy');
  assert.equal(dragoon.unit.icon.name, 'UsStrykerIcvIcon');
  assert.equal(dragoon.icon.name, 'UsIcvDragonIcon');
  assert.equal(dragoon.observedCost, 105);
  assert.equal(d.getOption(15).icon.name, 'WeaponMk44Bushmaster2Icon');
  assert.equal(d.getLoadout(63, [1473]).effectiveUnit.id, 332);
  assert.equal(d.getLoadout(63, [1473]).icon.name, 'UsMarineSrawIcon');
  assert.equal(d.getOption(138).icon.name, 'WeaponApkwsX7PylonIcon');
  assert.equal(d.getOption(172).icon.name, 'WeaponHydraX7PylonIcon');
  assert.equal(d.getAmmunition(225).icon.name, 'AmmoBukM2Icon');
  assert.equal(d.getAmmunition(559).icon.name, 'AmmoRim162Icon');
  assert.equal(d.getAmmunition(225).icon.key, d.getAmmunition(559).icon.key);
  assert.throws(() => d.getLoadout(22, [11, 15]), /slot/);
  assert.throws(() => d.getLoadout(11, [15]), /Invalid option/);
  const early = await loadVersion('1.0.7');
  assert.equal(early.getUnit(1).icon.name, d.getUnit(1).icon.name);
  assert.equal(early.getOption(186).unitId, null);
  assert.throws(() => early.getLoadout(22, [186]), /Invalid option/);
});

test('internal model names take priority within the same source asset only', async () => {
  const d = await loadVersion('1.5.0.2');
  assert.equal(d.getWeapon(569).icon.name, 'WeaponPrsmX2Icon');
  assert.equal(d.getAmmunition(321).icon.name, 'AmmoPbk500UIcon');
  assert.equal(d.getOption(166).icon.name, 'WeaponJagmX4Icon');
  assert.equal(d.getWeapon(319).icon.name, 'WeaponS400X4Icon');
  assert.equal(d.getAmmunition(220).icon.name, 'AmmoS40040N6Icon');
  assert.deepEqual(d.getOption(530).icon, { ...d.getWeapon(319).icon, match: 'weapon' });
  const early = await loadVersion('1.0.7');
  assert.equal(early.getWeapon(319).icon.name, 'WeaponInfPlaceholderIcon');
  assert.equal(early.getAmmunition(220).icon.name, 'AmmoTorM3Icon');
  assert.equal(early.getOption(530).icon, null);
  const beta = await loadVersion(27097349);
  assert.equal(beta.getOption(3444).icon.name, 'WeaponTowM41AeroIcon');
});

test('option pictures keep empty and generic choices separate from unit overrides', async () => {
  const d = await loadVersion('1.5.0.2');
  const squad = d.getOption(1856);
  assert.deepEqual(squad.weaponIds, []);
  assert.deepEqual(squad.icon, { key: 'weapons/INF_JAVELIN', name: 'WeaponInfJavelinLwcluIcon', match: 'model' });
  assert.equal(d.getLoadout(73, [1856]).icon.name, 'UsRangerJavelinIcon');
  assert.equal(d.getOption(38).picture, 'EMPTY');
  assert.equal(d.getOption(38).icon, null);
  assert.equal(d.getOption(1563).icon.name, 'UiAmmoTypeIcon');
  const option = d.getOption(3038);
  assert.equal(option.icon.match, 'generic');
  assert.equal(option.icon.name, 'UiModificationIcon');
  assert.equal(option.unitIcon.name, 'Dlc3SpecnazVympelRpoIcon');
  assert.equal(d.getLoadout(136, [3038]).icon, option.unitIcon);
});

test('an explicitly missing HUD asset stays unresolved in its build', async () => {
  const missing = (await loadVersion('1.1.1')).getWeapon(290);
  assert.equal(missing.hudIcon, 'FLOKS');
  assert.equal(missing.icon, null);
  assert.equal((await loadVersion('1.1.1.1')).getWeapon(290).icon.name, 'Weapon2A80VenaIcon');
});

test('each catalog keeps its own resupply values', async () => {
  const before = await loadVersion('1.2.2.1');
  const after = await loadVersion('1.3.0');
  assert.equal(before.getWeaponAmmo(11, 10)[0].ammunition.supplyCost, 165);
  const [binding] = after.getWeaponAmmo(11, 10);
  assert.equal(binding.ammunition.supplyCost, 660);
  assert.equal(binding.ammunition.resupplyTime, 30);
  assert.equal(binding.fullSupplyCost, 3960);
  assert.equal(before.getLoadout(11, [110]).fullSupplyCost, 990);
  assert.equal(after.getLoadout(11, [110]).fullSupplyCost, 3960);
});

test('Viper counts each JAGM rack and keeps fixed guns and decoys separate', async () => {
  const d = await loadVersion('1.5.0.2');
  const viper = d.getLoadout(86, [166]);
  assert.deepEqual(viper.weapons.map(w => [w.weaponId, w.count, w.fullSupplyCost]), [[84, 1, 120], [611, 2, 1200]]);
  const jagm = viper.weapons[1];
  assert.equal(jagm.weapon, d.getWeapon(611));
  assert.deepEqual(jagm.mounts.map(m => [m.optionId, m.position, m.turretId]), [[166, 1, 14], [166, 2, 14]]);
  assert.deepEqual(jagm.ammo.map(a => [a.quantityPerWeapon, a.quantity, a.fullSupplyCost]), [[4, 8, 1200]]);
  assert.equal(viper.supply.weapons, 1320);
  assert.equal(viper.supply.decoys, 1000);
  assert.equal(viper.fullSupplyCost, 2320);
  const both = d.getLoadout(86, [1745, 166]);
  assert.equal(both.weapons[1].count, 4);
  assert.equal(both.weapons[1].fullSupplyCost, 2400);
  assert.equal(d.getWeaponAmmo(86, 611)[0].quantity, 4);
  const old = (await loadVersion('1.0.7')).getLoadout(86, [166]);
  assert.equal(old.weapons[1].weapon.name, 'Hellfire');
  assert.equal(old.weapons[1].fullSupplyCost, 800);
});

test('armor and propulsion follow explicit choices while unrelated stations stay mounted', async () => {
  const d = await loadVersion('1.5.0.2');
  const dragoon = d.getLoadout(22, [1894, 15]);
  assert.deepEqual(dragoon.weapons.map(w => w.weaponId), [23, 27]);
  assert.equal(dragoon.armor.id, 301);
  assert.equal(dragoon.mobility.id, 238);
  assert.equal(dragoon.mobility.speedRoad, 100);
  assert.deepEqual(dragoon.supply, { weapons: 133.6, smoke: 100, aps: 400, decoys: 0, missingWeaponIds: [] });
  assert.equal(dragoon.fullSupplyCost, 633.6);
  const tank = d.getLoadout(9, [627, 623, 625]);
  assert.equal(tank.armor.id, 204);
  assert.equal(tank.mobility.id, 113);
  assert.deepEqual(tank.weapons.map(w => w.weaponId), [349, 7, 97]);
  assert.equal(tank.weapons[2].mounts[0].turretId, 465);
  assert.equal(d.getLoadout(9).mobility.id, 112);
  assert.deepEqual(d.getLoadout(5, [1589]).weapons.map(w => w.weaponId), [566, 27]);
  assert.deepEqual(d.getLoadout(628, [3068, 3072]).weapons.map(w => w.weaponId), [294, 7, 339, 310]);
  assert.equal(d.getLoadout(3, [469]).weapons.find(w => w.weaponId === 7).count, 3);
  assert.equal(d.getLoadout(3, [469]).supply.smoke, 100);
});

test('replacement squads use actual members and incomplete ammo never looks free', async () => {
  const d = await loadVersion(27569374);
  const squad = d.getLoadout(63, [1473]);
  assert.deepEqual(squad.weapons.map(w => [w.weaponId, w.count]), [[362, 8], [534, 8]]);
  assert.equal(squad.fullSupplyCost, 314);
  assert.equal(squad.weapons[1].mounts[0].role, 'special');
  const drone = d.getLoadout(363, [1548]);
  assert.equal(drone.flightPreset.id, 12);
  assert.deepEqual(drone.weapons[0].ammo.map(a => a.id), [1858, 3630]);
  assert.deepEqual(drone.weapons[0].ammo.map(a => [a.quantity, a.duplicateOf]), [[2, null], [0, 1858]]);
  assert.equal(drone.weapons[0].fullSupplyCost, 500);
  assert.equal(d.getLoadout(363, [1548, 1551]).weapons[0].fullSupplyCost, 1000);
  assert.deepEqual(d.getWeaponAmmo(363, 958).map(a => a.quantity), [1, 1]);
  const partial = d.getLoadout(5);
  assert.deepEqual(partial.supply.missingWeaponIds, [5]);
  assert.equal(partial.supply.weapons, null);
  assert.equal(partial.fullSupplyCost, null);
});

test('React supports SSR with a preloaded catalog and fallback for a lazy version', async () => {
  const catalog = await loadVersion(27569374);
  function Row() {
    const vehicle = useLoadout(22, [15, 1894]);
    return useUnits().version + ' ' + vehicle.icon.name + ' ' + vehicle.fullSupplyCost;
  }
  const render = props => renderToStaticMarkup(createElement(UnitsProvider, props, createElement(Row)));
  assert.equal(render({ catalog }), '1.5.0.2 UsIcvDragonIcon 633.6');
  assert.equal(render({ version: 27569374, fallback: 'loading' }), 'loading');
  assert.throws(() => renderToStaticMarkup(createElement(Row)), /UnitsProvider/);
});
