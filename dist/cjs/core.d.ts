import type { GameVersion, UnitCatalog, VersionData, VersionOptions, VersionResolution, VersionSelector } from './types.js';
export type * from './types.js';
export declare const latestVersion: GameVersion;
export declare const versions: readonly import("./types.js").VersionInfo[];
export declare const iconCatalogVersion: string;
export declare const resolveVersion: (selector?: VersionSelector | undefined, { strategy, crossSeriesTieBreak, sameSeriesOnly }?: VersionOptions) => VersionResolution;
export declare function createCatalog(data: VersionData, selector?: VersionSelector, options?: VersionOptions): UnitCatalog;
export declare function loadVersion(selector?: VersionSelector, options?: VersionOptions): Promise<UnitCatalog>;
