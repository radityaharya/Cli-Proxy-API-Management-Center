/**
 * Sponsor entries (intentionally empty in this fork).
 */
export type Sponsor = {
  /** 赞助商名称（直接展示，不做翻译）。 */
  name: string;
  /** 点击跳转地址。 */
  url: string;
  /** 可选小图标（与名称并排展示）。 */
  logo?: string;
};

export const SPONSORS: readonly Sponsor[] = [];
