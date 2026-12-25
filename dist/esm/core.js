import { loaders, manifest } from './registry.js';
import { resolveEquipment, weaponAmmo } from './equipment.js';
import { createVersionResolver } from './versions.js';
export const latestVersion = manifest.latest;
export const versions = manifest.versions;
export const iconCatalogVersion = manifest.iconCatalog;
export const resolveVersion = createVersionResolver(versions);
function resolveLoadout(data, match, unitId, ids) {
    const unit = data.units[unitId];
    if (!Object.hasOwn(data.units, unitId) || !unit)
        throw new RangeError(`Unknown unit ${unitId} in ${data.version}`);
    const selected = new Map();
    for (const id of ids) {
        const option = data.options[id];
        if (!option || option.unitId !== unitId)
            throw new RangeError(`Invalid option ${id} for unit ${unitId}`);
        if (selected.has(option.slotId))
            throw new RangeError(`Multiple choices for slot ${option.slotId}`);
        selected.set(option.slotId, option);
    }
    const options = unit.slotIds.flatMap(id => selected.get(id) ?? []);
    const signature = [...ids].sort((a, b) => a - b).join(',');
    const observedCost = data.observedPrices[unitId]?.[signature] ?? null;
    const optionCost = options.reduce((sum, option) => sum + option.cost, 0);
    let effectiveUnit = unit;
    let name, override, portrait;
    for (const option of options) {
        if (option.replaceUnitId) {
            const replacement = data.units[option.replaceUnitId];
            if (!replacement)
                throw new RangeError(`Missing replacement unit ${option.replaceUnitId}`);
            effectiveUnit = replacement;
        }
        if (option.replaceName)
            name = option.replaceName;
        if (option.thumbnailOverride)
            override = option;
        if (option.portraitOverride)
            portrait = option.portraitOverride;
    }
    return {
        ...match, buildId: data.buildId,
        unit, effectiveUnit, options,
        ...resolveEquipment(data, effectiveUnit, options),
        name: (name ?? effectiveUnit.name) + options.map(o => o.suffix).join(''),
        thumbnail: override?.thumbnailOverride ?? effectiveUnit.thumbnail,
        portrait: portrait ?? effectiveUnit.portrait,
        icon: override ? override.unitIcon : effectiveUnit.icon,
        baseCost: unit.baseCost, optionCost, observedCost,
        cost: observedCost ?? (unit.baseCost + optionCost),
    };
}
function catalogFor(data, info) {
    if (data.schemaVersion !== 1 || info.buildId !== data.buildId || info.manifestId !== data.manifestId ||
        info.channel !== data.channel || info.version !== data.version || info.releaseDate !== data.releaseDate) {
        throw new Error('Catalog does not match its Steam build');
    }
    const { version, requestedVersion, fallback, sameSeries, direction } = info;
    const match = { version, requestedVersion, fallback, sameSeries, direction };
    const lookup = (rows) => (id) => Object.hasOwn(rows, id) ? rows[id] : undefined;
    return {
        ...data, ...match,
        getUnit: lookup(data.units),
        getOption: lookup(data.options),
        getSlot: lookup(data.slots),
        getWeapon: lookup(data.weapons),
        getAmmunition: lookup(data.ammunition),
        getAbility: lookup(data.abilities),
        getWeaponAmmo: (unitId, weaponId) => weaponAmmo(data, unitId, weaponId),
        getLoadout: (unitId, optionIds = []) => resolveLoadout(data, match, unitId, optionIds),
    };
}
export function createCatalog(data, selector = data.version, options) {
    return catalogFor(data, resolveVersion(selector, options));
}
const pending = new Map();
export async function loadVersion(selector = latestVersion, options) {
    const info = resolveVersion(selector, options);
    const { version } = info;
    let request = pending.get(version);
    if (!request) {
        request = loaders[version]().then(data => catalogFor(data, resolveVersion(version, { strategy: 'exact' }))).catch(error => {
            pending.delete(version);
            throw error;
        });
        pending.set(version, request);
    }
    const catalog = await request;
    return info.fallback ? catalogFor(catalog, info) : catalog;
}
