import type { LoadoutWeapon, Option, Unit, VersionData, WeaponAmmo } from './types.js';
export declare function weaponAmmo(data: VersionData, unitId: number, weaponId: number): WeaponAmmo[];
export declare function resolveEquipment(data: VersionData, unit: Unit, options: readonly Option[]): {
    weapons: LoadoutWeapon[];
    armor: import("./types.js").Armor | null;
    mobility: import("./types.js").Mobility | null;
    flightPreset: import("./types.js").FlightPreset | null;
    supply: {
        weapons: number | null;
        smoke: number;
        aps: number;
        decoys: number;
        missingWeaponIds: number[];
    };
    fullSupplyCost: number | null;
};
