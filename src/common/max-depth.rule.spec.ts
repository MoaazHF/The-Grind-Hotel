import {
  buildSchema,
  getIntrospectionQuery,
  parse,
  specifiedRules,
  validate,
} from 'graphql';
import { maxDepth } from './max-depth.rule';

describe('maxDepth', () => {
  const schema = buildSchema('type Query { a: Query, id: Int }');
  const refused = (query: string) =>
    validate(schema, parse(query), [...specifiedRules, maxDepth(3)]).some((e) =>
      e.message.includes('levels deep'),
    );

  it.each([
    ['exactly at the limit', '{ a { a { id } } }', false],
    ['one too deep', '{ a { a { a { id } } } }', true],
    ['inline fragment', '{ a { a { ... on Query { a { id } } } } }', true],
    [
      'fragments',
      '{ a { ...F } } fragment F on Query { a { ...G } } fragment G on Query { a { id } }',
      true,
    ],
    [
      'second operation',
      'query A { id } query B { a { a { a { id } } } }',
      true,
    ],
    ['introspection', getIntrospectionQuery(), false],
  ])('%s', (_, query, expected) => {
    expect(refused(query)).toBe(expected);
  });

  it('finishes on a fragment that includes itself', () => {
    const query = '{ ...F } fragment F on Query { a { ...F } }';
    expect(validate(schema, parse(query), [maxDepth(3)])).toEqual([]);
  });
});
