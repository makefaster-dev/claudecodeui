/**
 * i18n Configuration
 *
 * Configures i18next for internationalization support.
 * Features:
 * - English ships with the entry bundle; every other language's catalogs are
 *   code-split and downloaded only when that language is active
 * - Language detection from localStorage
 * - Fallback to English for missing translations
 * - Development mode warnings for missing keys
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
// eslint-disable-next-line import-x/order
import LanguageDetector from 'i18next-browser-languagedetector';

// English is the fallback language and always ships with the entry.
import enCommon from './locales/en/common.json';
import enSettings from './locales/en/settings.json';
import enAuth from './locales/en/auth.json';
import enSidebar from './locales/en/sidebar.json';
import enChat from './locales/en/chat.json';
import enCodeEditor from './locales/en/codeEditor.json';
// eslint-disable-next-line import-x/order
import enTasks from './locales/en/tasks.json';

// Import supported languages configuration
import { languages } from './languages.js';

const NAMESPACES = ['common', 'settings', 'auth', 'sidebar', 'chat', 'codeEditor', 'tasks'];

// Every non-English catalog is a lazy chunk; only the active language's
// files are ever downloaded.
const localeModules = import.meta.glob('./locales/*/*.json');

const loadedLanguages = new Set(['en']);

const isSupportedLanguage = (lng) => languages.some((lang) => lang.value === lng);

async function loadLanguageBundles(lng) {
  if (loadedLanguages.has(lng) || !isSupportedLanguage(lng)) {
    return false;
  }
  const bundles = await Promise.all(
    NAMESPACES.map(async (ns) => {
      const loader = localeModules[`./locales/${lng}/${ns}.json`];
      if (!loader) return null;
      const module = await loader();
      return [ns, module.default];
    })
  );
  for (const bundle of bundles) {
    if (bundle) {
      i18n.addResourceBundle(lng, bundle[0], bundle[1], true, true);
    }
  }
  loadedLanguages.add(lng);
  return true;
}

// Get saved language preference from localStorage
const getSavedLanguage = () => {
  try {
    const saved = localStorage.getItem('userLanguage');
    // Validate that the saved language is supported
    if (saved && isSupportedLanguage(saved)) {
      return saved;
    }
    return 'en';
  } catch {
    return 'en';
  }
};

const savedLanguage = getSavedLanguage();

// Initialize i18next
i18n
  .use(LanguageDetector) // Detect user language
  .use(initReactI18next) // Pass i18n instance to react-i18next
  .init({
    // Non-English catalogs are added on demand via addResourceBundle.
    resources: {
      en: {
        common: enCommon,
        settings: enSettings,
        auth: enAuth,
        sidebar: enSidebar,
        chat: enChat,
        codeEditor: enCodeEditor,
        tasks: enTasks,
      },
    },

    // Start from English until the saved language's catalogs are loaded, so
    // the UI never renders bare keys.
    lng: 'en',

    // Fallback language when a translation is missing
    fallbackLng: 'en',

    // Enable debug mode in development (logs missing keys to console)
    debug: false,

    // Namespaces - load only what's needed
    ns: NAMESPACES,
    defaultNS: 'common',

    // Key separator for nested keys (default: '.')
    keySeparator: '.',

    // Namespace separator (default: ':')
    nsSeparator: ':',

    // Save missing translations (disabled - requires manual review)
    saveMissing: false,

    // Interpolation settings
    interpolation: {
      escapeValue: false, // React already escapes values
    },

    // React-specific settings
    react: {
      useSuspense: true, // Use Suspense for lazy-loading
      bindI18n: 'languageChanged', // Re-render on language change
      bindI18nStore: false, // Don't re-render on resource changes
    },

    // Detection options
    detection: {
      // Order of language detection (local storage first)
      order: ['localStorage'],

      // Keys to look for in localStorage
      lookupLocalStorage: 'userLanguage',

      // Cache user language
      caches: ['localStorage'],
    },
  });

// Activate the saved non-English language once its catalogs arrive.
if (savedLanguage !== 'en') {
  void loadLanguageBundles(savedLanguage).then(() => i18n.changeLanguage(savedLanguage));
}

// Save language preference when it changes, and pull in catalogs for
// languages selected at runtime (e.g. from the settings screen).
i18n.on('languageChanged', (lng) => {
  try {
    localStorage.setItem('userLanguage', lng);
  } catch (error) {
    console.error('Failed to save language preference:', error);
  }
  void loadLanguageBundles(lng).then((justLoaded) => {
    // Re-apply the language so components re-render with the new catalogs.
    if (justLoaded) void i18n.changeLanguage(lng);
  });
});

export default i18n;
