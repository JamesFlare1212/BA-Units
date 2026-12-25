import type {
  Ability, ById, LoadoutWeapon, Option, TurretMount, Unit, VersionData, WeaponAmmo, WeaponMount,
} from './types.js';

const kg = (value: number) => Number(value.toFixed(8));

export function weaponAmmo(data: VersionData, unitId: number, weaponId: number): WeaponAmmo[] {
  const bindings = data.units[unitId]?.ammoByWeapon;
  if (!bindings || !Object.hasOwn(bindings, weaponId)) return [];
  return (bindings[weaponId] ?? []).map(row => ({
    ...row, ammunition: data.ammunition[row.ammunitionId]!,
  }));
}

type ActiveTurret = TurretMount & { optionId: number | null };

function activeTurrets(data: VersionData, unit: Unit, options: readonly Option[]): ActiveTurret[] {
  const stations = new Map<string, ActiveTurret>();
  function mount({ position, turretId }: TurretMount, optionId: number | null) {
    const kind = data.turrets[turretId]!.dynamic ? 'dynamic' : 'fixed';
    stations.set(kind + position, { position, turretId, optionId });
  }
  if (unit.defaultTurrets) {
    for (const turret of unit.defaultTurrets) mount(turret, null);
  } else {
    const replaced = new Set(options.flatMap(o =>
      data.slots[o.slotId]!.optionIds.flatMap(id => data.options[id]!.turretIds)));
    for (const turretId of unit.turretIds) {
      const turret = data.turrets[turretId]!;
      if (turret.isDefault && !turret.parentId && !replaced.has(turretId)) {
        mount({ position: stations.size, turretId }, null);
      }
    }
  }
  for (const option of options) {
    const mounts = option.turretMounts ?? option.turretIds.map((turretId, i) => ({
      turretId, position: stations.size + i,
    }));
    for (const turret of mounts) mount(turret, option.id);
  }
  const children = new Map<number, number[]>();
  for (const id of unit.turretIds) {
    const parent = data.turrets[id]!.parentId;
    if (!parent) continue;
    const ids = children.get(parent) ?? [];
    ids.push(id);
    children.set(parent, ids);
  }
  const result: ActiveTurret[] = [];
  function add(turret: ActiveTurret) {
    result.push(turret);
    for (const turretId of children.get(turret.turretId) ?? []) add({ ...turret, turretId });
  }
  for (const turret of [...stations.values()].sort((a, b) => a.position - b.position)) add(turret);
  return result;
}

function equippedWeapons(data: VersionData, unit: Unit, options: readonly Option[]): LoadoutWeapon[] {
  const groups = new Map<number, WeaponMount[]>();
  function equip(id: number, mount: WeaponMount) {
    const mounts = groups.get(id) ?? [];
    mounts.push(mount);
    groups.set(id, mounts);
  }
  for (const turret of activeTurrets(data, unit, options)) {
    for (const id of data.turrets[turret.turretId]!.weaponIds) equip(id, { source: 'turret', ...turret });
  }
  for (const memberId of unit.memberIds) {
    const { primaryWeaponId, specialWeaponId } = data.members[memberId]!;
    if (primaryWeaponId) equip(primaryWeaponId, { source: 'member', memberId, role: 'primary' });
    if (specialWeaponId) equip(specialWeaponId, { source: 'member', memberId, role: 'special' });
  }
  return Array.from(groups, ([weaponId, mounts]) => {
    const count = mounts.length;
    const ammo = weaponAmmo(data, unit.id, weaponId).map((row, index, rows) => {
      const first = rows.findIndex(r => r.ammunitionId === row.ammunitionId &&
        r.order === row.order && r.quantity === row.quantity);
      const duplicateOf = first === index ? null : rows[first]!.id;
      const instances = duplicateOf === null ? count : 0;
      return {
        ...row, duplicateOf, quantityPerWeapon: row.quantity, quantity: row.quantity * instances,
        fullSupplyCost: kg(row.fullSupplyCost * instances),
      };
    });
    return {
      weaponId, weapon: data.weapons[weaponId]!, count, mounts, ammo,
      fullSupplyCost: ammo.length ? kg(ammo.reduce((sum, row) => sum + row.fullSupplyCost, 0)) : null,
    };
  });
}

function defaultItem<T extends { isDefault: boolean }>(items: ById<T>, ids: readonly number[]) {
  for (const id of ids) if (items[id]?.isDefault) return items[id]!;
  return null;
}

export function resolveEquipment(data: VersionData, unit: Unit, options: readonly Option[]) {
  let armor = defaultItem(data.armors, unit.armorIds);
  let mobility = defaultItem(data.mobility, unit.mobilityIds);
  let smoke = 0, aps = 0, decoys = 0;
  function applyAbility(ability: Ability) {
    if (ability.smokeAmmoId && ability.smokeQuantity) {
      smoke = kg(ability.smokeQuantity * data.ammunition[ability.smokeAmmoId]!.supplyCost);
    }
    if (ability.isAps) aps = kg(ability.apsQuantity * ability.apsSupplyCost);
    if (ability.isDecoy) decoys = kg(ability.decoyQuantity * ability.decoySupplyCost);
  }
  for (const id of unit.abilityIds) {
    const ability = data.abilities[id]!;
    if (ability.isDefault) applyAbility(ability);
  }
  for (const option of options) {
    if (option.armorId) armor = data.armors[option.armorId] ?? null;
    if (option.mobilityId) mobility = data.mobility[option.mobilityId] ?? null;
    for (const id of option.abilityIds) applyAbility(data.abilities[id]!);
  }
  const weapons = equippedWeapons(data, unit, options);
  const missingWeaponIds: number[] = [];
  let subtotal = 0;
  for (const weapon of weapons) {
    if (weapon.fullSupplyCost === null) missingWeaponIds.push(weapon.weaponId);
    else subtotal += weapon.fullSupplyCost;
  }
  const weaponCost = missingWeaponIds.length ? null : kg(subtotal);
  return {
    weapons, armor, mobility,
    flightPreset: mobility?.flightPresetId ? data.flightPresets[mobility.flightPresetId] ?? null : null,
    supply: { weapons: weaponCost, smoke, aps, decoys, missingWeaponIds },
    fullSupplyCost: weaponCost === null ? null : kg(weaponCost + smoke + aps + decoys),
  };
}
