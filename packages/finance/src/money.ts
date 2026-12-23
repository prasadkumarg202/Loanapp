import Decimal from "decimal.js";

// 40 significant digits keeps compound-interest powers exact enough for
// 40-year schedules; we only round when presenting rupee/paise values.
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;

/** Round to paise (2 decimal places), half-up, the convention used on Indian statements. */
export function toPaise(value: Dec | number): number {
  return new D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

/** Round to whole rupees, half-up. */
export function toRupees(value: Dec | number): number {
  return new D(value).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

export class FinanceInputError extends Error {
  constructor(
    public readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = "FinanceInputError";
  }
}

export function assertFinite(field: string, value: number): void {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new FinanceInputError(field, `${field} must be a number`);
  }
}
