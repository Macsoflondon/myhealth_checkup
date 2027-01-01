export declare const columnsInTypes: (
  types: string,
) => Map<string, Set<string>>;
export declare const argumentsInTypes: (
  types: string,
) => Map<string, Set<string>>;
export declare const compareColumns: (
  inTypes: ReadonlyMap<string, ReadonlySet<string>>,
  live: ReadonlyMap<string, ReadonlySet<string>>,
  partitions?: ReadonlySet<string>,
) => string[];
export declare const parseLiveColumns: (output: string) => {
  live: Map<string, Set<string>>;
  partitions: Set<string>;
};
export declare const publicDifferences: (lines: readonly string[]) => string[];
