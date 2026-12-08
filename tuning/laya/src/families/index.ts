import { crm } from "./crm";
import { energy } from "./energy";
import { hr } from "./hr";
import { logistics } from "./logistics";
import { retail } from "./retail";
import type { Family, FamilyName } from "./types";

export type { Family, FamilyName, PoolColumn, PoolValueGroup } from "./types";

/** Every family, by name. */
export const FAMILIES: Record<FamilyName, Family> = { crm, logistics, hr, retail, energy };

/** The families practice, dev and reserved splits may draw from. */
export const PRACTICE_FAMILIES: Family[] = [crm, logistics, hr, retail];

/** The held-out family. Only the sealed-split code paths may draw from it. */
export const HELD_OUT_FAMILY: Family = energy;
