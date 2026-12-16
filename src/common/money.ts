import { ColumnOptions } from 'typeorm';

/**
 * PostgreSQL sends numeric as text. A number is fine for showing a price, but
 * calculate totals in SQL: in JavaScript 0.1 + 0.2 is not 0.3.
 */
export const moneyColumn: ColumnOptions = {
  type: 'numeric',
  precision: 10,
  scale: 2,
  transformer: { from: Number, to: (value: number) => value },
};
