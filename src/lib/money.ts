/** Money is computed in whole numbers, so the browser and the server always agree. */
export function convert(priceSar: number, rate: number, decimals: number): number {
  const cents = BigInt(Math.round(priceSar * 100));
  const micro = BigInt(Math.round(rate * 1_000_000));
  const divisor = 10n ** BigInt(8 - decimals);
  const units = (cents * micro + divisor / 2n) / divisor;
  return Number(units) / 10 ** decimals;
}

export function format(amount: number, decimals: number, symbol: string): string {
  const whole = Number.isInteger(amount);
  const n = amount.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : decimals,
    maximumFractionDigits: decimals,
  });
  return `${n} ${symbol}`;
}
