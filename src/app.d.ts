import type { Session } from '#lib/api/types.ts';
import type { Language } from '#lib/i18n/locale.ts';
declare global {
  namespace App {
    interface Error {
      trace_id?: string;
    }
    interface Locals {
      language: Language;
      languageConfirmed: boolean;
      session?: Promise<Session>;
      getSession: () => Promise<Session>;
    }
  }
}
export {};
