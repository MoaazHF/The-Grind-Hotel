import { DefaultNamingStrategy } from 'typeorm';
import { snakeCase } from 'typeorm/util/StringUtils';

/** firstName in code is first_name in the database, so raw SQL needs no quotes. */
export class SnakeNamingStrategy extends DefaultNamingStrategy {
  columnName(property: string, customName: string, prefixes: string[]): string {
    return snakeCase([...prefixes, customName || property].join('_'));
  }

  joinColumnName(relation: string, referencedColumn: string): string {
    return snakeCase(`${relation}_${referencedColumn}`);
  }
}
