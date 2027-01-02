import type { Session } from '#lib/api/types.ts';
import type { crawlerPolicy } from '#lib/server/crawler.server.ts';
import type { Language } from '#lib/i18n/locale.ts';
declare global {
  namespace App {
    interface PageData {
      indexPublic: boolean;
      readOnlyCrawler: boolean;
    }
    interface Error {
      trace_id?: string;
    }
    interface Locals {
      crawler: ReturnType<typeof crawlerPolicy>;
      language: Language;
      languageConfirmed: boolean;
      session?: Promise<Session>;
      getSession: () => Promise<Session>;
    }
  }
}
export {};
