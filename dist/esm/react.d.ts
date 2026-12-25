import type { ReactNode } from 'react';
import type { UnitCatalog, VersionOptions, VersionSelector } from './core.js';
type AsyncProps = VersionOptions & {
    version?: VersionSelector;
    fallback?: ReactNode;
    errorFallback?: (error: Error) => ReactNode;
    children?: ReactNode;
};
export type UnitsProviderProps = (AsyncProps & {
    catalog?: never;
}) | {
    catalog: UnitCatalog;
    version?: never;
    children?: ReactNode;
};
export declare function UnitsProvider(props: UnitsProviderProps): import("react").FunctionComponentElement<import("react").ProviderProps<UnitCatalog | null>> | import("react").FunctionComponentElement<AsyncProps>;
export declare function useUnits(): UnitCatalog;
export declare const useUnit: (id: number) => import("./types.js").Unit | undefined;
export declare const useSlot: (id: number) => import("./types.js").Slot | undefined;
export declare const useOption: (id: number) => import("./types.js").Option | undefined;
export declare const useLoadout: (unitId: number, optionIds?: readonly number[]) => import("./types.js").Loadout;
export declare const useWeapon: (id: number) => import("./types.js").Weapon | undefined;
export declare const useAmmunition: (id: number) => import("./types.js").Ammunition | undefined;
export declare const useWeaponAmmo: (unitId: number, weaponId: number) => readonly import("./types.js").WeaponAmmo[];
export declare const useAbility: (id: number) => import("./types.js").Ability | undefined;
export {};
