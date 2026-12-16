import {
  ASTVisitor,
  GraphQLError,
  Kind,
  SelectionSetNode,
  ValidationContext,
} from 'graphql';

/**
 * Refuses queries with more than `limit` levels of nested fields.
 * Introspection (`__schema`) is skipped: graphql has its own limit for it.
 */
export const maxDepth =
  (limit: number) =>
  (context: ValidationContext): ASTVisitor => {
    // Each fragment is measured once, so reusing it many times stays cheap
    const fragments = new Map<string, number>();

    const fragmentDepth = (name: string): number => {
      if (!fragments.has(name)) {
        fragments.set(name, 0); // stops a fragment that includes itself
        fragments.set(name, depthOf(context.getFragment(name)?.selectionSet));
      }
      return fragments.get(name);
    };

    const depthOf = (set?: SelectionSetNode): number => {
      let deepest = 0;
      for (const node of set?.selections ?? []) {
        let depth = 0;
        if (node.kind === Kind.FRAGMENT_SPREAD) {
          depth = fragmentDepth(node.name.value);
        } else if (node.kind === Kind.INLINE_FRAGMENT) {
          depth = depthOf(node.selectionSet);
        } else if (!node.name.value.startsWith('__')) {
          depth = 1 + depthOf(node.selectionSet);
        }
        deepest = Math.max(deepest, depth);
      }
      return deepest;
    };

    return {
      OperationDefinition(node) {
        if (depthOf(node.selectionSet) > limit) {
          context.reportError(
            new GraphQLError(`Queries can be at most ${limit} levels deep`, {
              nodes: node,
            }),
          );
        }
      },
    };
  };
