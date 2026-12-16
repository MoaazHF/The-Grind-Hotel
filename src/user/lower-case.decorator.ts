import { Transform } from 'class-transformer';

/** Sara@mail.com and sara@mail.com are the same account. */
export const LowerCase = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  );
