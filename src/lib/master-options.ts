export const PARTY_TYPES = ['ALL', 'PURCHASE', 'SALES', 'SUB CONTRACT', 'MAINTENANCE', 'SERVICE', 'OTHERS'] as const;
export type PartyType = (typeof PARTY_TYPES)[number];

export const DURGA_UNITS = ['NOS', 'KGS', 'MTS', 'SET', 'BOX', 'TONNE', 'GMS', 'MM'] as const;
export type DurgaUnit = (typeof DURGA_UNITS)[number];
