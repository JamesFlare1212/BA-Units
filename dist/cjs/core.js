"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveVersion = exports.iconCatalogVersion = exports.versions = exports.latestVersion = void 0;
exports.createCatalog = createCatalog;
exports.loadVersion = loadVersion;
const registry_js_1 = require("./registry.js");
const equipment_js_1 = require("./equipment.js");
const versions_js_1 = require("./versions.js");
exports.latestVersion = registry_js_1.manifest.latest;
exports.versions = registry_js_1.manifest.versions;
exports.iconCatalogVersion = registry_js_1.manifest.iconCatalog;
exports.resolveVersion = (0, versions_js_1.createVersionResolver)(exports.versions);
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
        ...(0, equipment_js_1.resolveEquipment)(data, effectiveUnit, options),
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
        getWeaponAmmo: (unitId, weaponId) => (0, equipment_js_1.weaponAmmo)(data, unitId, weaponId),
        getLoadout: (unitId, optionIds = []) => resolveLoadout(data, match, unitId, optionIds),
    };
}
function createCatalog(data, selector = data.version, options) {
    return catalogFor(data, (0, exports.resolveVersion)(selector, options));
}
const pending = new Map();
async function loadVersion(selector = exports.latestVersion, options) {
    const info = (0, exports.resolveVersion)(selector, options);
    const { version } = info;
    let request = pending.get(version);
    if (!request) {
        request = registry_js_1.loaders[version]().then(data => catalogFor(data, (0, exports.resolveVersion)(version, { strategy: 'exact' }))).catch(error => {
            pending.delete(version);
            throw error;
        });
        pending.set(version, request);
    }
    const catalog = await request;
    return info.fallback ? catalogFor(catalog, info) : catalog;
}
