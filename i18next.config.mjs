import { defineConfig } from 'i18next-cli';

export default defineConfig({
  locales: ['zh-CN', 'en-US'],
  extract: {
    defaultNS: false,
    extractFromComments: false,
    functions: ['t', 'i18n'],
    input: ['src/**/*.{ts,tsx}'],
    output: 'src/i18n/locales/{{language}}.json',
    primaryLanguage: 'zh-CN',
    removeUnusedKeys: false,
    secondaryLanguages: ['en-US'],
    sort: false,
    useTranslationNames: [],
  },
});
