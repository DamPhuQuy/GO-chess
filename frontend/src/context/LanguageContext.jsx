import { createContext, useContext, useState } from "react";

const LanguageContext = createContext(null);
const STORAGE_KEY = "go-language";
const languages = {
  en: { locale: "en-US", t: (english) => english },
  vi: { locale: "vi-VN", t: (english, vietnamese) => vietnamese },
};

function readLanguage() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
}

export function LanguageProvider({ children }) {
  const [language, setCurrentLanguage] = useState(readLanguage);

  function setLanguage(nextLanguage) {
    setCurrentLanguage(nextLanguage);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextLanguage);
    } catch {
      // Keep switching available when the browser blocks storage.
    }
  }

  return (
    <LanguageContext.Provider value={{ language, setLanguage, ...languages[language] }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
