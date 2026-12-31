export declare const columnsInTypes: (
  types: string,
) => Map<string, Set<string>>;
export declare const argumentsInTypes: (
  types: string,
) => Map<string, Set<string>>;
export declare const compareColumns: (
  inTypes: ReadonlyMap<string, ReadonlySet<string>>,
  live: ReadonlyMap<string, ReadonlySet<string>>,
) => string[];
export declare const parseLiveColumns: (
  output: string,
) => Map<string, Set<string>>;
