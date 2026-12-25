'use client';

import { Fragment, createContext, createElement, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { loadVersion } from './core.js';
import type { UnitCatalog, VersionOptions, VersionSelector } from './core.js';

const Context = createContext<UnitCatalog | null>(null);

type AsyncProps = VersionOptions & {
  version?: VersionSelector;
  fallback?: ReactNode;
  errorFallback?: (error: Error) => ReactNode;
  children?: ReactNode;
};

export type UnitsProviderProps =
  | (AsyncProps & { catalog?: never })
  | { catalog: UnitCatalog; version?: never; children?: ReactNode };

function AsyncProvider({ version, strategy, crossSeriesTieBreak, sameSeriesOnly, children, fallback, errorFallback }: AsyncProps) {
  const [result, setResult] = useState<UnitCatalog | Error | null>(null);
  useEffect(() => {
    let active = true;
    loadVersion(version, { strategy, crossSeriesTieBreak, sameSeriesOnly }).then(
      catalog => { if (active) setResult(catalog); },
      error => { if (active) setResult(error instanceof Error ? error : new Error(String(error))); },
    );
    return () => { active = false; };
  }, [version, strategy, crossSeriesTieBreak, sameSeriesOnly]);
  if (!result) return createElement(Fragment, null, fallback);
  if (result instanceof Error) {
    if (errorFallback) return createElement(Fragment, null, errorFallback(result));
    throw result;
  }
  return createElement(Context.Provider, { value: result }, children);
}

export function UnitsProvider(props: UnitsProviderProps) {
  if (props.catalog) return createElement(Context.Provider, { value: props.catalog }, props.children);
  const key = JSON.stringify([props.version, props.strategy, props.crossSeriesTieBreak, props.sameSeriesOnly]);
  return createElement(AsyncProvider, { ...props, key });
}

export function useUnits(): UnitCatalog {
  const catalog = useContext(Context);
  if (!catalog) throw new Error('useUnits must be used within UnitsProvider');
  return catalog;
}

export const useUnit = (id: number) => useUnits().getUnit(id);
export const useSlot = (id: number) => useUnits().getSlot(id);
export const useOption = (id: number) => useUnits().getOption(id);
export const useLoadout = (unitId: number, optionIds?: readonly number[]) => useUnits().getLoadout(unitId, optionIds);
export const useWeapon = (id: number) => useUnits().getWeapon(id);
export const useAmmunition = (id: number) => useUnits().getAmmunition(id);
export const useWeaponAmmo = (unitId: number, weaponId: number) => useUnits().getWeaponAmmo(unitId, weaponId);
export const useAbility = (id: number) => useUnits().getAbility(id);
