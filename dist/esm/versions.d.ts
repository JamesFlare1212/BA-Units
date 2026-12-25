import type { VersionInfo, VersionOptions, VersionResolution, VersionSelector } from './types.js';
export declare function createVersionResolver(available: readonly VersionInfo[]): (selector?: VersionSelector, { strategy, crossSeriesTieBreak, sameSeriesOnly }?: VersionOptions) => VersionResolution;
