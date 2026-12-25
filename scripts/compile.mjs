import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { iconResolver } from './icons.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function readVerified(path, digest) {
  const text = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
  if (sha256(text) !== digest) throw new Error('Digest mismatch: ' + path);
  return JSON.parse(text);
}

function index(rows, transform) {
  return Object.fromEntries(rows.map(row => [row.Id, { id: row.Id, ...transform(row) }]));
}

const order = (a, b) => (a.Order ?? 0) - (b.Order ?? 0) || a.Id - b.Id;

function links(rows, parent, child) {
  const groups = {};
  for (const row of [...rows].sort(order)) (groups[row[parent]] ??= []).push(row[child]);
  return id => groups[id] ?? [];
}

function slots(row, prefix, first, last) {
  const result = [];
  for (let i = first; i <= last; i++) {
    const id = row[prefix + i + 'Id'];
    if (id > 0) result.push(id);
  }
  return result;
}

function assignDefaultTurrets(rows, units, turrets, modifications, options) {
  const links = Map.groupBy(rows, row => row.UnitId);
  for (const unit of Object.values(units)) {
    const positions = new Map();
    for (const slotId of unit.slotIds) {
      for (const id of modifications[slotId].optionIds) {
        for (const { turretId, position } of options[id].turretMounts) {
          positions.set(turretId, position);
        }
      }
    }
    const roots = (links.get(unit.id) ?? []).filter(row => {
      const turret = turrets[row.TurretId];
      return turret.isDefault && !turret.parentId;
    }).sort(order);
    const mounts = new Map();
    for (const { TurretId: id } of roots) {
      const position = positions.get(id);
      if (position !== undefined && !mounts.has(position)) mounts.set(position, id);
    }
    for (const { TurretId: id, Order } of roots) {
      if (positions.has(id)) continue;
      let position = Order ?? 0;
      while (mounts.has(position)) position++;
      mounts.set(position, id);
    }
    unit.defaultTurrets = [...mounts].map(([position, turretId]) => ({ position, turretId }));
  }
}

function localized(eng, chi) {
  return row => {
    const key = row.UIName?.trim();
    const label = dict => {
      const text = dict[key?.toLowerCase()] || (key && !/^custom_(option|slot)_/i.test(key) ? key : row.Name);
      return text.replace(/<[^>]+>/g, '').trim();
    };
    return { en: label(eng), zh: label(chi) };
  };
}

function observations(records, units, options) {
  const prices = {};
  for (const { UnitId, Options, Cost } of records) {
    if (!Number.isSafeInteger(UnitId) || !Array.isArray(Options) || !Options.every(Number.isSafeInteger) ||
        !Number.isSafeInteger(Cost) || Cost < 0) throw new Error('Invalid replay record for unit ' + UnitId);
    const ids = [...Options].sort((a, b) => a - b);
    const parts = ids.map(id => options[id]);
    const key = ids.join(',');
    const group = prices[UnitId] ??= {};
    if (Object.hasOwn(group, key) || !units[UnitId] || parts.some(p => p?.unitId !== UnitId) ||
        new Set(parts.map(p => p.slotId)).size !== ids.length) {
      throw new Error(`Invalid recorded loadout ${UnitId} [${key}]`);
    }
    group[key] = Cost;
  }
  return prices;
}

export function compile(root, entry, iconCatalog, iconSource) {
  const { version, steamBuildId: buildId, releaseDate, channel, files } = entry;
  const read = name => readVerified(join(root, version, name), files[name]);
  const manifest = read('manifest.json');
  const evidence = read('evidence.json');
  const release = read('release.json');
  const verification = evidence.steamVerification;
  const steam = evidence.steamBuild;
  if (manifest.game_version !== version || evidence.version !== version ||
      ('clientVersion' in release && release.clientVersion !== version) ||
      (release.evidence && (release.evidence.level !== evidence.level || release.evidence.referenceVersion !== version)) ||
      steam.buildId !== buildId || release.steamBuildId !== buildId || buildId <= 0 ||
      verification?.version !== version || verification.playerSettings.version !== version ||
      !verification.verifiedChunks?.length || !verification.resource || verification.unityVersion !== manifest.unity_version ||
      (!verification.localizationAssets && !verification.localizationSha256) ||
      steam.appId !== 1604270 || steam.depotId !== 1604271 ||
      typeof steam.manifestId !== 'string' || !/^\d+$/.test(steam.manifestId) ||
      ('steam_app_id' in manifest && manifest.steam_app_id !== steam.appId) ||
      ('steam_build_id' in manifest && manifest.steam_build_id !== buildId) ||
      ('localization_keys' in manifest && manifest.localization_keys !== verification.localizationKeys) ||
      ('steam_manifest_id' in manifest && (manifest.steam_manifest_id !== steam.manifestId ||
        manifest.source_sha256 !== verification.exportSha256)) ||
      ('source_object_sha256' in manifest && manifest.source_object_sha256 !== verification.objectSha256) ||
      ('localization_bundle_sha256' in manifest && manifest.localization_bundle_sha256 !== verification.localizationSha256) ||
      (/\.pte/i.test(version) && channel !== 'openbeta') ||
      evidence.level !== 'A' || entry.kind !== 'snapshot' ||
      (release.channel ?? 'public') !== channel || release.releaseDate !== releaseDate) {
    throw new Error('Inconsistent snapshot metadata for ' + version);
  }
  const meta = { version, buildId, releaseDate, channel, manifestId: evidence.steamBuild.manifestId };
  const t = {};
  for (const [table, count] of Object.entries(manifest.row_counts)) {
    const rows = read('tables/' + table + '.json');
    if (rows.length !== count || rows.some(row => !Number.isSafeInteger(row.Id)) ||
        new Set(rows.map(row => row.Id)).size !== count) throw new Error('Invalid table ' + table);
    t[table] = rows;
  }
  if (Object.keys(t).length !== 24 || manifest.total_rows !== Object.values(t).reduce((n, a) => n + a.length, 0)) {
    throw new Error('Incomplete tables for ' + version);
  }
  const eng = read('localization/eng.json');
  const chi = read('localization/chi.json');
  const keys = Object.keys(eng);
  if (keys.length !== verification.localizationKeys || keys.length !== Object.keys(chi).length ||
      keys.some(key => !Object.hasOwn(chi, key))) throw new Error('Invalid localization keys for ' + version);
  const label = localized(eng, chi);
  const icons = iconResolver(iconCatalog);
  if (iconSource && (iconSource.version !== version || iconSource.steamBuildId !== buildId ||
      iconSource.steamManifestId !== steam.manifestId)) throw new Error('Mismatched icon catalog for ' + version);
  const missingHud = (table, row) => iconSource?.unresolved.some(issue =>
    issue.reason === 'notInBuildCatalog' && issue.table === table && issue.id === row.Id &&
    issue.field === 'HUDIcon' && issue.value === row.HUDIcon);
  const countries = index(t.Countries, r => ({
    name: r.Name, flag: r.FlagFileName, icon: icons.flag(r.FlagFileName),
  }));
  const specializations = index(t.Specializations, r => ({
    name: r.Name, countryId: r.CountryId, label: label(r), iconKey: r.Icon,
  }));
  const weapons = index(t.Weapons, r => ({
    name: r.HUDName, internalName: r.Name, hudIcon: r.HUDIcon,
    icon: missingHud('Weapons', r) ? null : icons.weapon(r.HUDIcon, r),
    type: r.Type, magazineSize: r.MagazineSize, reloadMin: r.MagazineReloadTimeMin,
    reloadMax: r.MagazineReloadTimeMax, aimMin: r.AimTimeMin, aimMax: r.AimTimeMax,
    burstMin: r.ShotsPerBurstMin, burstMax: r.ShotsPerBurstMax, shotInterval: r.TimeBetweenShotsInBurst,
    burstIntervalMin: r.TimeBetweenBurstsMin, burstIntervalMax: r.TimeBetweenBurstsMax,
    canShootOnTheMove: r.CanShootOnTheMove, stabilizerQuality: r.StabilizerQuality,
    radarDependent: r.IsRadarDependent ?? null,
  }));
  const ammunition = index(t.Ammunitions, r => ({
    name: r.HUDName, internalName: r.Name, hudIcon: r.HUDIcon,
    icon: missingHud('Ammunitions', r) ? null : icons.ammo(r),
    hudMultiplier: r.HUDMultiplier, supplyCost: r.SupplyCost, resupplyTime: r.ResupplyTime,
    damage: r.Damage, stressDamage: r.StressDamage, groundRange: r.GroundRange,
    minRange: r.MinimalRange, lowAltitudeRange: r.LowAltRange, highAltitudeRange: r.HighAltRange,
    penetrationAtMinRange: r.PenetrationAtMinRange, penetrationAtGroundRange: r.PenetrationAtGroundRange,
    muzzleVelocity: r.MuzzleVelocity,
    smokeDuration: r.SmokeDuration, radioFuseDistance: r.RadioFuseDistance,
  }));
  const abilities = index(t.Abilities, r => ({
    name: r.Name, isDefault: r.IsDefault, smokeAmmoId: r.SmokeAmmunitionId || null,
    smokeQuantity: r.SmokeAmmunitionQuantity, smokeCooldown: r.SmokeCooldown,
    isAps: r.IsAPS, apsQuantity: r.APSQuantity, apsSupplyCost: r.APSSupplyCost, apsResupplyTime: r.APSResupplyTime,
    isDecoy: r.IsDecoy, decoyQuantity: r.DecoyQuantity, decoySupplyCost: r.DecoySupplyCost,
    decoyResupplyTime: r.DecoyResupplyTime, isResupply: r.IsResupplyAbility ?? null,
    canResupply: r.CanResupply ?? null,
    canSelfSupply: r.CanSelfSupply ?? null, resupplyRadius: r.ResupplyRadius ?? null,
    resupplyPoints: r.ResupplyPoints ?? null, supplyPointCost: r.SupplyPointCost ?? null,
  }));
  const turretWeapons = links(t.TurretWeapons, 'TurretId', 'WeaponId');
  const turrets = index(t.Turrets, r => ({
    name: r.Name, isDefault: r.IsDefault, parentId: r.ParentTurretId || null,
    dynamic: r.IsDynamicTurret ?? null, weaponIds: turretWeapons(r.Id),
  }));
  const members = index(t.SquadMembers, r => ({
    unitId: r.UnitId, primaryWeaponId: r.PrimaryWeaponId || null, specialWeaponId: r.SpecialWeaponId || null,
  }));
  const slotIds = links(t.Modifications, 'UnitId', 'Id');
  const optionIds = links(t.Options, 'ModificationId', 'Id');
  const turretIds = links(t.TurretUnits, 'UnitId', 'TurretId');
  const abilityIds = links(t.UnitAbilities, 'UnitId', 'AbilityId');
  const squadWeapons = links(t.SquadWeapons, 'UnitId', 'WeaponId');
  const squadMembers = links(t.SquadMembers, 'UnitId', 'Id');
  const armorIds = links(t.UnitArmors, 'UnitId', 'ArmorId');
  const mobilityIds = links(t.UnitPropulsions, 'UnitId', 'MobilityId');
  const sensorIds = links(t.SensorUnits, 'UnitId', 'SensorId');
  const transports = links(t.TransportAvailabilities, 'SpecializationAvailabilityId', 'UnitId');
  const units = index(t.Units, r => ({
    name: r.HUDName.trim(), internalName: r.Name, thumbnail: r.ThumbnailFileName, portrait: r.PortraitFileName,
    icon: icons.unit(r.ThumbnailFileName), countryId: r.CountryId, type: r.Type, category: r.CategoryType,
    role: r.Role, inArmory: r.DisplayInArmory, baseCost: r.Cost, weight: r.Weight, infantrySlots: r.InfantrySlots,
    stealth: r.Stealth, slotIds: slotIds(r.Id), turretIds: turretIds(r.Id), abilityIds: abilityIds(r.Id),
    squadWeaponIds: squadWeapons(r.Id), memberIds: squadMembers(r.Id), armorIds: armorIds(r.Id),
    mobilityIds: mobilityIds(r.Id), sensorIds: sensorIds(r.Id), availability: [], ammoByWeapon: {},
  }));
  for (const r of t.SpecializationAvailabilities) {
    units[r.UnitId].availability.push({
      specializationId: r.SpecializationId, transportIds: transports(r.Id),
      maxByExperience: [r.MaxAvailabilityXp0, r.MaxAvailabilityXp1, r.MaxAvailabilityXp2, r.MaxAvailabilityXp3],
    });
  }
  for (const r of t.WeaponAmmunitions.sort(order)) {
    const ammo = ammunition[r.AmmunitionId];
    const rows = units[r.UnitId].ammoByWeapon[r.WeaponId] ??= [];
    rows.push({
      id: r.Id, ammunitionId: ammo.id, quantity: r.Quantity, order: r.Order,
      fullSupplyCost: Number((r.Quantity * ammo.supplyCost).toFixed(8)),
    });
  }
  const modifications = index(t.Modifications, r => ({
    unitId: r.UnitId, name: r.Name, label: label(r), type: r.Type, order: r.Order, optionIds: optionIds(r.Id),
  }));
  const equipment = { units, members, weapons, ammunition };
  const options = index(t.Options, r => {
    const slot = modifications[r.ModificationId];
    const turretMounts = [];
    for (let position = 0; position <= 20; position++) {
      const turretId = r['Turret' + position + 'Id'];
      if (turretId > 0) turretMounts.push({ position, turretId });
    }
    const turretIds = turretMounts.map(mount => mount.turretId);
    const weaponIds = turretIds.flatMap(id => turrets[id].weaponIds);
    const thumbnail = r.ThumbnailOverride ?? null;
    return {
      unitId: slot?.unitId ?? null, slotId: r.ModificationId, name: r.Name, label: label(r),
      order: r.Order, isDefault: r.IsDefault, cost: r.Cost, replaceUnitId: r.ReplaceUnitId || null,
      replaceName: r.ReplaceUnitName || null, suffix: r.ConcatenateWithUnitName || null,
      thumbnailOverride: thumbnail, portraitOverride: r.PortraitOverride ?? null,
      unitIcon: icons.unit(thumbnail), picture: r.OptionPicture,
      icon: icons.option(r, weaponIds, units[slot?.unitId]?.ammoByWeapon ?? {}, equipment),
      armorId: r.ArmorId || null, mobilityId: r.MobilityId || null, abilityIds: slots(r, 'Ability', 1, 3),
      mainSensorId: r.MainSensorId || null, extraSensorId: r.ExtraSensorId || null,
      stealthOverride: r.StealthOverride, dynamicTurret: r.IsDynamicTurretOption ?? null,
      turretIds, turretMounts, weaponIds,
    };
  });
  assignDefaultTurrets(t.TurretUnits, units, turrets, modifications, options);
  const records = files['observed-loadouts.json'] ? read('observed-loadouts.json') : null;
  const expected = evidence.observedLoadouts;
  if ((records && (records.version !== version || records.source !== 'Official replay UnitInfos' ||
      !Number.isSafeInteger(records.matches) || records.matches < 1 || !Array.isArray(records.loadouts))) ||
      (records?.loadouts.length ?? 0) !== entry.observations ||
      (expected && (expected.version !== version || expected.count !== entry.observations ||
        expected.matches !== (records?.matches ?? 0)))) {
    throw new Error('Invalid observations for ' + version);
  }
  const observedPrices = observations(records?.loadouts ?? [], units, options);
  const armors = index(t.Armors, r => ({
    name: r.Name, isDefault: r.IsDefault, health: r.MaxHealthPoints, armor: r.ArmorValue,
    kinetic: [r.KinArmorFront, r.KinArmorSides, r.KinArmorRear, r.KinArmorTop],
    heat: [r.HeatArmorFront, r.HeatArmorSides, r.HeatArmorRear, r.HeatArmorTop],
  }));
  const mobility = index(t.Mobility, r => ({
    name: r.Name, isDefault: r.IsDefault, weight: r.Weight, amphibious: r.IsAmphibious,
    speedRoad: r.MaxSpeedRoad, speedOffRoad: r.MaxCrossCountrySpeed, flightPresetId: r.FlyPresetId || null,
  }));
  const flightPresets = index(t.PlaneFlyPresets, r => ({
    name: r.Name, minSpeed: r.MinSpeed, maxSpeed: r.MaxSpeed, afterburnSpeed: r.AfterburnSpeed,
  }));
  const sensors = index(t.Sensors, r => ({
    name: r.Name, isDefault: r.IsDefault, ground: r.OpticsGround,
    lowAltitude: r.OpticsLowAltitude, highAltitude: r.OpticsHighAltitude,
  }));
  return {
    schemaVersion: 1, ...meta, countries, specializations, units, slots: modifications, options, turrets,
    members, weapons, ammunition, abilities, armors, mobility, flightPresets, sensors, observedPrices,
  };
}
