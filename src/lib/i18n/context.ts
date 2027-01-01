import { createContext } from 'svelte';
import { createFormatters } from '#lib/format.ts';
import { languages, type Language, type LanguagePicker } from './locale.ts';
import { translate, type Translator } from './messages.ts';

const formats = new Map(languages.map((code) => [code, createFormatters(code)]));

type ChooseLanguage = (next: Language, picker: LanguagePicker) => void;

function languageContext(current: () => Language, choose: ChooseLanguage) {
  const t: Translator = (key, ...values) => translate(current(), key, ...values);
  const local = () => formats.get(current())!;
  return {
    t,
    current,
    choose,
    formatNumber: (value: number | null | undefined) => local().formatNumber(value),
    formatSize: (value: number | null | undefined) => local().formatSize(value),
    dateLabel: (value?: string | null) => local().dateLabel(value),
    entityDates: (created?: string | null, updated?: string | null) =>
      local().entityDates(created, updated),
    plural: (count: number, one: string, few: string, many: string) =>
      local().plural(count, one, few, many),
  };
}
const [useLanguage, setLanguage] = createContext<ReturnType<typeof languageContext>>();
export { useLanguage };

export function provideLanguage(current: () => Language, choose: ChooseLanguage) {
  return setLanguage(languageContext(current, choose));
}
