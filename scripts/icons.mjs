const normalize = text => text?.trim().replaceAll('\\', '/').toLowerCase();
const model = text => normalize(text)?.normalize('NFKD').replaceAll('×', 'x').replace(/[^\p{L}\p{N}]/gu, '');

const attributes = {
  ARMOR1: 'Armor', ARMOR2: 'Armor', ARMOR3: 'Armor',
  FUEL1: 'Fuel', FUEL2: 'Fuel', FUEL3: 'Fuel',
  OPTIC1: 'Optics', OPTIC2: 'Optics', APS: 'APS', ECM: 'ECM',
  SMOKE: 'Smoke screen', SMOKE_ARMOR: 'Smoke screen', LASER: 'Laser designation',
  ENGINE2: 'Mobility Icon', AZP23_RADAR: 'Ability_Radar',
  MOD_INF_SEATS: 'Seats', MOD_CARGO: 'Load capacity',
};

export function iconResolver({ names, models, internalNames }) {
  const keys = new Map(Object.keys(names).map(key => [normalize(key), key]));
  if (keys.size !== Object.keys(names).length) throw new Error('Ambiguous BA-icons keys');
  const modelIndex = new Map();
  for (const [primary, group] of Object.entries(models)) {
    const index = new Map();
    for (const [name, labels] of Object.entries(group)) {
      for (const label of labels) {
        const id = model(label);
        if (id) index.set(id, index.has(id) && index.get(id) !== name ? null : name);
      }
    }
    modelIndex.set(primary, index);
  }

  function find(value, row, match = 'asset') {
    const key = keys.get(normalize(value));
    if (!key) return null;
    const primary = names[key];
    const candidates = modelIndex.get(primary);
    const exact = row && internalNames[primary + '/' + row.Name.trim()];
    const name = exact ?? candidates?.get(model(row?.HUDName)) ?? candidates?.get(model(row?.Name));
    return { key, name: name ?? primary, match: name ? 'model' : match };
  }

  function unit(value) {
    if (!value) return null;
    const key = normalize(value);
    return find(key) ?? find(key + '-label') ?? find(key.replace(/^outline\//, ''));
  }

  function weapon(value, row) {
    if (!value) return null;
    const key = 'weapons/' + value.trim();
    return find(key, row) ?? find(key + '-WeaponIcon', row);
  }

  function option(row, weaponIds, bindings, { units, members, weapons, ammunition }) {
    const value = row.OptionPicture?.split(/[\\/]/).at(-1)?.trim();
    if (!value || value === 'EMPTY') return null;
    const direct = weapon(value.replace(/-OptIcon$/i, '')) ?? find('ammo/AMMO_' + value);
    if (direct) {
      const replacement = units[row.ReplaceUnitId];
      const memberWeapons = replacement?.memberIds.flatMap(id =>
        [members[id].primaryWeaponId, members[id].specialWeaponId]) ?? [];
      const matching = [...weaponIds, ...memberWeapons].map(id => weapons[id]?.icon).filter(icon => icon?.key === direct.key);
      const first = matching[0];
      if (replacement && first?.name === direct.name) return direct;
      if (first?.match === 'model' && matching.every(icon => icon.name === first.name)) return first;
      return direct;
    }
    const attr = attributes[value] ?? (value.endsWith('_APS') ? 'APS' : value.endsWith('_ECM') ? 'ECM' : null);
    if (attr) return find('icons/' + attr, null, 'attribute');
    if (/-label$/i.test(value)) return unit(value);
    const rounds = /^(MLRS|ARTY|MORTAR|TOCHKA)_|^(STINGER|AIM9|HELFIRE_AA)_MOD$/.test(value);
    const choices = rounds
      ? weaponIds.flatMap(id => (bindings[id] ?? []).map(b => ammunition[b.ammunitionId].icon))
      : weaponIds.map(id => weapons[id].icon);
    const first = choices[0];
    if (first && choices.every(x => x?.name === first.name)) {
      return { ...first, match: rounds ? 'ammunition' : 'weapon' };
    }
    return find(rounds ? 'icons/ammo type' : 'icons/Modification Icon', null, 'generic');
  }

  return { unit, weapon, option, ammo: row => find('ammo/' + row.HUDIcon, row), flag: key => find('flags/' + key) };
}
