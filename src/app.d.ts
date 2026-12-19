import type { Session } from '#lib/api/types.ts';
declare global {
  namespace App {
    interface Locals {
      session?: Promise<Session>;
      getSession: () => Promise<Session>;
    }
  }
}
export {};
