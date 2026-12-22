export interface BodyType { id: string; stout?: boolean; height: number; scale: number }
/** A row of BHLab's body table, by id ("male-heavy") or code ("H01"). */
export const typeOf: (id: string) => BodyType;
