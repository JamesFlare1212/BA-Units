"use strict";
'use client';
Object.defineProperty(exports, "__esModule", { value: true });
exports.useAbility = exports.useWeaponAmmo = exports.useAmmunition = exports.useWeapon = exports.useLoadout = exports.useOption = exports.useSlot = exports.useUnit = void 0;
exports.UnitsProvider = UnitsProvider;
exports.useUnits = useUnits;
const react_1 = require("react");
const core_js_1 = require("./core.js");
const Context = (0, react_1.createContext)(null);
function AsyncProvider({ version, strategy, crossSeriesTieBreak, sameSeriesOnly, children, fallback, errorFallback }) {
    const [result, setResult] = (0, react_1.useState)(null);
    (0, react_1.useEffect)(() => {
        let active = true;
        (0, core_js_1.loadVersion)(version, { strategy, crossSeriesTieBreak, sameSeriesOnly }).then(catalog => { if (active)
            setResult(catalog); }, error => { if (active)
            setResult(error instanceof Error ? error : new Error(String(error))); });
        return () => { active = false; };
    }, [version, strategy, crossSeriesTieBreak, sameSeriesOnly]);
    if (!result)
        return (0, react_1.createElement)(react_1.Fragment, null, fallback);
    if (result instanceof Error) {
        if (errorFallback)
            return (0, react_1.createElement)(react_1.Fragment, null, errorFallback(result));
        throw result;
    }
    return (0, react_1.createElement)(Context.Provider, { value: result }, children);
}
function UnitsProvider(props) {
    if (props.catalog)
        return (0, react_1.createElement)(Context.Provider, { value: props.catalog }, props.children);
    const key = JSON.stringify([props.version, props.strategy, props.crossSeriesTieBreak, props.sameSeriesOnly]);
    return (0, react_1.createElement)(AsyncProvider, { ...props, key });
}
function useUnits() {
    const catalog = (0, react_1.useContext)(Context);
    if (!catalog)
        throw new Error('useUnits must be used within UnitsProvider');
    return catalog;
}
const useUnit = (id) => useUnits().getUnit(id);
exports.useUnit = useUnit;
const useSlot = (id) => useUnits().getSlot(id);
exports.useSlot = useSlot;
const useOption = (id) => useUnits().getOption(id);
exports.useOption = useOption;
const useLoadout = (unitId, optionIds) => useUnits().getLoadout(unitId, optionIds);
exports.useLoadout = useLoadout;
const useWeapon = (id) => useUnits().getWeapon(id);
exports.useWeapon = useWeapon;
const useAmmunition = (id) => useUnits().getAmmunition(id);
exports.useAmmunition = useAmmunition;
const useWeaponAmmo = (unitId, weaponId) => useUnits().getWeaponAmmo(unitId, weaponId);
exports.useWeaponAmmo = useWeaponAmmo;
const useAbility = (id) => useUnits().getAbility(id);
exports.useAbility = useAbility;
