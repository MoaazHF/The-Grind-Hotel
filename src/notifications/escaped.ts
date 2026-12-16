/** Template tag that escapes every value, so user input cannot add HTML. */
export const escaped = (
  parts: TemplateStringsArray,
  ...values: (string | number)[]
) =>
  String.raw(
    { raw: parts },
    ...values.map((value) =>
      String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    ),
  );
