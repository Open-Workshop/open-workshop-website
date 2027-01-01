import type { components as ManagerComponents } from './manager';
import type { components as AccessComponents } from './access';

export type M = ManagerComponents['schemas'];
export type A = AccessComponents['schemas'];
export type Mod = M['ModRead'];
export type Game = M['GameRead'];
export type Modpack = M['ModpackRead'];
export type Resource = M['ResourceRead'];
export type Profile = M['ProfileRead'];
export type ProfileGeneral = M['ProfileGeneralRead'];
export type Right = A['BaseRight'];
export type CatalogKind = 'mod' | 'modpack' | 'game';
export type Entity = Mod | Modpack | Game;
export interface CatalogCard {
  versionId?: number;
  buildId?: number;
  id: number;
  kind: CatalogKind;
  name: string;
  shortDescription: string;
  shortHtml: string;
  logo: string;
  downloads: number | null;
  sizeDirect: number | null;
  sizeTorrent: number | null;
  sizeUnpacked: number | null;
  rating: number | null;
  modsCount: number | null;
  gameId: number | null;
  adult: boolean;
  visibility?: number | null;
}
export interface Collection<T> {
  items: T[];
  pagination: {
    page: number;
    page_size: number;
    total: number;
    has_next: boolean;
    has_previous: boolean;
  };
}
export interface Session {
  authenticated: boolean;
  known: boolean;
  id: number | null;
  profile: ProfileGeneral | null;
  canAddMod: boolean;
  canAddModpack: boolean;
  canAddGame: boolean;
  genreRights: { add: boolean; edit: boolean; delete: boolean };
}
