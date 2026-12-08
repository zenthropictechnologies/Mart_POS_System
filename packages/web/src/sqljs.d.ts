declare module 'sql.js' {
  export interface SqlJsDatabase {
    exec: (sql: string) => Array<{ columns: string[]; values: unknown[][] }>;
    close: () => void;
  }
  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => SqlJsDatabase;
  }
  export default function initSqlJs(config?: {
    locateFile?: (url: string, scriptDirectory: string) => string;
  }): Promise<SqlJsStatic>;
}
