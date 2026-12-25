'use client';
import { Fragment, createContext, createElement, useContext, useEffect, useState } from 'react';
import { loadVersion } from './core.js';
const Context = createContext(null);
function AsyncProvider({ version, strategy, crossSeriesTieBreak, sameSeriesOnly, children, fallback, errorFallback }) {
    const [result, setResult] = useState(null);
    useEffect(() => {
        let active = true;
        loadVersion(version, { strategy, crossSeriesTieBreak, sameSeriesOnly }).then(catalog => { if (active)
            setResult(catalog); }, error => { if (active)
            setResult(error instanceof Error ? error : new Error(String(error))); });
        return () => { active = false; };
    }, [version, strategy, crossSeriesTieBreak, sameSeriesOnly]);
    if (!result)
        return createElement(Fragment, null, fallback);
    if (result instanceof Error) {
        if (errorFallback)
            return createElement(Fragment, null, errorFallback(result));
        throw result;
    }
    return createElement(Context.Provider, { value: result }, children);
}
export function UnitsProvider(props) {
    if (props.catalog)
        return createElement(Context.Provider, { value: props.catalog }, props.children);
    const key = JSON.stringify([props.version, props.strategy, props.crossSeriesTieBreak, props.sameSeriesOnly]);
    return createElement(AsyncProvider, { ...props, key });
}
export function useUnits() {
    const catalog = useContext(Context);
    if (!catalog)
        throw new Error('useUnits must be used within UnitsProvider');
    return catalog;
}
export const useUnit = (id) => useUnits().getUnit(id);
export const useSlot = (id) => useUnits().getSlot(id);
export const useOption = (id) => useUnits().getOption(id);
export const useLoadout = (unitId, optionIds) => useUnits().getLoadout(unitId, optionIds);
export const useWeapon = (id) => useUnits().getWeapon(id);
export const useAmmunition = (id) => useUnits().getAmmunition(id);
export const useWeaponAmmo = (unitId, weaponId) => useUnits().getWeaponAmmo(unitId, weaponId);
export const useAbility = (id) => useUnits().getAbility(id);
