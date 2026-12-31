export declare const LOG: string;
export declare const TEST_COOKIE: string;
export declare const ANNOTATION: string;
export declare const missingObject: (
  url: string,
  status: number,
  body: () => Promise<string>,
) => Promise<string | null>;
