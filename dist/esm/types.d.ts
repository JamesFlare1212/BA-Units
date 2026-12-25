import type { GameVersion, IconName } from './registry.js';
export type { GameVersion, IconName };
export type VersionSelector = string | number;
export type VersionStrategy = 'nearest' | 'previous' | 'exact';
export interface VersionOptions {
    readonly strategy?: VersionStrategy;
    readonly crossSeriesTieBreak?: 'newer' | 'older';
    readonly sameSeriesOnly?: boolean;
}
export type Channel = 'public' | 'openbeta';
export type ById<T> = Readonly<Record<number, T>>;
export type Label = {
    readonly en: string;
    readonly zh: string;
};
export type IconRef = {
    readonly key: string;
    readonly name: IconName;
    readonly match: 'asset' | 'model' | 'attribute' | 'weapon' | 'ammunition' | 'generic';
};
interface Release {
    readonly version: GameVersion;
    readonly buildId: number;
    readonly manifestId: string;
    readonly releaseDate: string;
    readonly channel: Channel;
}
export interface VersionInfo extends Release {
    readonly path: string;
    readonly sha256: string;
}
export interface VersionMatch {
    readonly requestedVersion: string;
    readonly version: GameVersion;
    readonly fallback: boolean;
    readonly sameSeries: boolean;
    readonly direction: 'exact' | 'older' | 'newer';
}
export type VersionResolution = VersionInfo & VersionMatch;
interface Named {
    readonly id: number;
    readonly name: string;
}
export interface AmmoBinding {
    readonly id: number;
    readonly ammunitionId: number;
    readonly quantity: number;
    readonly order: number;
    readonly fullSupplyCost: number;
}
export interface TurretMount {
    readonly position: number;
    readonly turretId: number;
}
export interface Unit extends Named {
    readonly internalName: string;
    readonly icon: IconRef | null;
    readonly thumbnail: string;
    readonly portrait: string;
    readonly countryId: number;
    readonly type: number;
    readonly category: number;
    readonly role: number;
    readonly inArmory: boolean;
    readonly baseCost: number;
    readonly weight: number;
    readonly stealth: number;
    readonly infantrySlots: number;
    readonly slotIds: readonly number[];
    readonly turretIds: readonly number[];
    readonly defaultTurrets?: readonly TurretMount[];
    readonly abilityIds: readonly number[];
    readonly squadWeaponIds: readonly number[];
    readonly memberIds: readonly number[];
    readonly armorIds: readonly number[];
    readonly mobilityIds: readonly number[];
    readonly sensorIds: readonly number[];
    readonly availability: readonly {
        readonly specializationId: number;
        readonly transportIds: readonly number[];
        readonly maxByExperience: readonly [number, number, number, number];
    }[];
    readonly ammoByWeapon: ById<readonly AmmoBinding[]>;
}
export interface Slot extends Named {
    readonly unitId: number;
    readonly label: Label;
    readonly type: number;
    readonly order: number;
    readonly optionIds: readonly number[];
}
export interface Option extends Named {
    readonly unitId: number | null;
    readonly slotId: number;
    readonly label: Label;
    readonly order: number;
    readonly isDefault: boolean;
    readonly cost: number;
    readonly replaceUnitId: number | null;
    readonly replaceName: string | null;
    readonly suffix: string | null;
    readonly thumbnailOverride: string | null;
    readonly portraitOverride: string | null;
    readonly unitIcon: IconRef | null;
    readonly picture: string | null;
    readonly icon: IconRef | null;
    readonly armorId: number | null;
    readonly mobilityId: number | null;
    readonly mainSensorId: number | null;
    readonly extraSensorId: number | null;
    readonly stealthOverride: number;
    readonly dynamicTurret: boolean | null;
    readonly abilityIds: readonly number[];
    readonly turretIds: readonly number[];
    readonly turretMounts?: readonly TurretMount[];
    readonly weaponIds: readonly number[];
}
export interface Weapon extends Named {
    readonly internalName: string;
    readonly hudIcon: string;
    readonly icon: IconRef | null;
    readonly type: number;
    readonly magazineSize: number;
    readonly reloadMin: number;
    readonly reloadMax: number;
    readonly aimMin: number;
    readonly aimMax: number;
    readonly burstMin: number;
    readonly burstMax: number;
    readonly shotInterval: number;
    readonly burstIntervalMin: number;
    readonly burstIntervalMax: number;
    readonly canShootOnTheMove: boolean;
    readonly stabilizerQuality: number;
    readonly radarDependent: boolean | null;
}
export interface Ammunition extends Named {
    readonly internalName: string;
    readonly hudIcon: string | null;
    readonly icon: IconRef | null;
    readonly hudMultiplier: number;
    readonly supplyCost: number;
    readonly resupplyTime: number;
    readonly damage: number;
    readonly stressDamage: number;
    readonly groundRange: number;
    readonly minRange: number;
    readonly lowAltitudeRange: number;
    readonly highAltitudeRange: number;
    readonly penetrationAtMinRange: number;
    readonly penetrationAtGroundRange: number;
    readonly muzzleVelocity: number;
    readonly smokeDuration: number;
    readonly radioFuseDistance: number;
}
export interface Ability extends Named {
    readonly isDefault: boolean;
    readonly smokeAmmoId: number | null;
    readonly smokeQuantity: number;
    readonly smokeCooldown: number;
    readonly isAps: boolean;
    readonly apsQuantity: number;
    readonly apsSupplyCost: number;
    readonly apsResupplyTime: number;
    readonly isDecoy: boolean;
    readonly decoyQuantity: number;
    readonly decoySupplyCost: number;
    readonly decoyResupplyTime: number;
    readonly isResupply: boolean | null;
    readonly canResupply: boolean | null;
    readonly canSelfSupply: boolean | null;
    readonly resupplyRadius: number | null;
    readonly resupplyPoints: number | null;
    readonly supplyPointCost: number | null;
}
export interface Turret extends Named {
    readonly isDefault: boolean;
    readonly parentId: number | null;
    readonly dynamic: boolean | null;
    readonly weaponIds: readonly number[];
}
export interface Member {
    readonly id: number;
    readonly unitId: number;
    readonly primaryWeaponId: number | null;
    readonly specialWeaponId: number | null;
}
export interface Armor extends Named {
    readonly isDefault: boolean;
    readonly health: number;
    readonly armor: number;
    readonly kinetic: readonly [number, number, number, number];
    readonly heat: readonly [number, number, number, number];
}
export interface Mobility extends Named {
    readonly isDefault: boolean;
    readonly weight: number;
    readonly amphibious: boolean;
    readonly speedRoad: number;
    readonly speedOffRoad: number;
    readonly flightPresetId: number | null;
}
export interface FlightPreset extends Named {
    readonly minSpeed: number;
    readonly maxSpeed: number;
    readonly afterburnSpeed: number;
}
export interface VersionData extends Release {
    readonly schemaVersion: 1;
    readonly countries: ById<Named & {
        readonly flag: string | null;
        readonly icon: IconRef | null;
    }>;
    readonly specializations: ById<Named & {
        readonly countryId: number;
        readonly label: Label;
        readonly iconKey: string | null;
    }>;
    readonly units: ById<Unit>;
    readonly slots: ById<Slot>;
    readonly options: ById<Option>;
    readonly turrets: ById<Turret>;
    readonly members: ById<Member>;
    readonly weapons: ById<Weapon>;
    readonly ammunition: ById<Ammunition>;
    readonly abilities: ById<Ability>;
    readonly armors: ById<Armor>;
    readonly mobility: ById<Mobility>;
    readonly flightPresets: ById<FlightPreset>;
    readonly sensors: ById<Named & Readonly<{
        isDefault: boolean;
        ground: number;
        lowAltitude: number;
        highAltitude: number;
    }>>;
    readonly observedPrices: ById<Readonly<Record<string, number>>>;
}
export type WeaponMount = (TurretMount & {
    readonly source: 'turret';
    readonly optionId: number | null;
}) | {
    readonly source: 'member';
    readonly memberId: number;
    readonly role: 'primary' | 'special';
};
export interface WeaponAmmo extends AmmoBinding {
    readonly ammunition: Ammunition;
}
export interface LoadoutAmmo extends WeaponAmmo {
    readonly quantityPerWeapon: number;
    readonly duplicateOf: number | null;
}
export interface LoadoutWeapon {
    readonly weaponId: number;
    readonly weapon: Weapon;
    readonly count: number;
    readonly mounts: readonly WeaponMount[];
    readonly ammo: readonly LoadoutAmmo[];
    readonly fullSupplyCost: number | null;
}
export interface SupplyBreakdown {
    readonly weapons: number | null;
    readonly smoke: number;
    readonly aps: number;
    readonly decoys: number;
    readonly missingWeaponIds: readonly number[];
}
export interface Loadout extends VersionMatch {
    readonly buildId: number;
    readonly unit: Unit;
    readonly effectiveUnit: Unit;
    readonly options: readonly Option[];
    readonly name: string;
    readonly thumbnail: string;
    readonly portrait: string;
    readonly icon: IconRef | null;
    readonly baseCost: number;
    readonly optionCost: number;
    readonly observedCost: number | null;
    readonly cost: number;
    readonly weapons: readonly LoadoutWeapon[];
    readonly armor: Armor | null;
    readonly mobility: Mobility | null;
    readonly flightPreset: FlightPreset | null;
    readonly supply: SupplyBreakdown;
    readonly fullSupplyCost: number | null;
}
export interface UnitCatalog extends VersionData, VersionMatch {
    getUnit(id: number): Unit | undefined;
    getOption(id: number): Option | undefined;
    getSlot(id: number): Slot | undefined;
    getWeapon(id: number): Weapon | undefined;
    getAmmunition(id: number): Ammunition | undefined;
    getAbility(id: number): Ability | undefined;
    getWeaponAmmo(unitId: number, weaponId: number): readonly WeaponAmmo[];
    getLoadout(unitId: number, optionIds?: readonly number[]): Loadout;
}
