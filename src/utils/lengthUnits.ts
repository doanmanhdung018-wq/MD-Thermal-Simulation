export type LengthUnit = 'mm' | 'cm' | 'm' | 'in';

export const LENGTH_UNITS: { id: LengthUnit; label: string; factorToMm: number }[] = [
  { id: 'mm', label: 'mm', factorToMm: 1 },
  { id: 'cm', label: 'cm', factorToMm: 10 },
  { id: 'm', label: 'm', factorToMm: 1000 },
  { id: 'in', label: 'in', factorToMm: 25.4 },
];

export function getFactorToMm(unit: LengthUnit): number {
  switch (unit) {
    case 'cm':
      return 10;
    case 'm':
      return 1000;
    case 'in':
      return 25.4;
    case 'mm':
    default:
      return 1;
  }
}

export function fromMm(valueMm: number, unit: LengthUnit): number {
  const factor = getFactorToMm(unit);
  if (factor === 1) return valueMm;
  return Number((valueMm / factor).toPrecision(7));
}

export function toMm(valueInUnit: number, unit: LengthUnit): number {
  const factor = getFactorToMm(unit);
  if (factor === 1) return valueInUnit;
  return Number((valueInUnit * factor).toPrecision(9));
}
