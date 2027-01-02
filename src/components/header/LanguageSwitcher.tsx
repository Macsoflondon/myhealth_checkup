import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import i18nInstance, { chooseLanguage } from "@/i18n/config";

// All languages with GB English as the base
const languages = [
  { code: "en", name: "English (UK)", flag: "🇬🇧", isBase: true },
  { code: "fr", name: "Français", flag: "🇫🇷" },
  { code: "es", name: "Español", flag: "🇪🇸" },
  { code: "de", name: "Deutsch", flag: "🇩🇪" },
  { code: "it", name: "Italiano", flag: "🇮🇹" },
  { code: "pt", name: "Português", flag: "🇵🇹" },
  { code: "pt-BR", name: "Português (Brasil)", flag: "🇧🇷" },
  { code: "nl", name: "Nederlands", flag: "🇳🇱" },
  { code: "pl", name: "Polski", flag: "🇵🇱" },
  { code: "ar", name: "العربية", flag: "🇸🇦" },
  { code: "zh", name: "中文", flag: "🇨🇳" },
  { code: "ja", name: "日本語", flag: "🇯🇵" },
];

type Language = (typeof languages)[number];

/** Resolve the active language against the shared i18next singleton. */
const resolveLanguage = (code: string | undefined): Language =>
  languages.find((lang) => lang.code === code) ||
  languages.find((lang) => lang.code === code?.split("-")[0]) ||
  languages[0];

/** Subscribes to the singleton so every chunk stays in sync after a change. */
const useActiveLanguage = (): Language => {
  const [code, setCode] = useState<string>(i18nInstance.language ?? "en");

  useEffect(() => {
    const onChanged = (next: string) => setCode(next);
    i18nInstance.on("languageChanged", onChanged);
    setCode(i18nInstance.language ?? "en");
    return () => {
      i18nInstance.off("languageChanged", onChanged);
    };
  }, []);

  return resolveLanguage(code);
};

const changeAppLanguage = (languageCode: string) => {
  chooseLanguage(languageCode);
  document.documentElement.lang =
    languageCode === "en" ? "en-GB" : languageCode;
  document.documentElement.dir = languageCode === "ar" ? "rtl" : "ltr";
};

const LanguageList = ({ onSelect }: { onSelect?: () => void } = {}) => {
  const currentLanguage = useActiveLanguage();

  const handleLanguageChange = (languageCode: string) => {
    if (languageCode !== currentLanguage.code) changeAppLanguage(languageCode);
    onSelect?.();
  };

  return (
    <div className="grid grid-cols-1 gap-1">
      {languages.map((language) => (
        <button
          key={language.code}
          type="button"
          onClick={() => handleLanguageChange(language.code)}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
            currentLanguage.code === language.code
              ? "bg-[#e70d69]/10 text-[#e70d69] font-medium"
              : "hover:bg-[#081129]/5 text-[#081129]"
          }`}
        >
          <span className="text-lg leading-none">{language.flag}</span>
          <span className="text-sm flex-1">{language.name}</span>
          {language.isBase && (
            <span className="text-xs text-[#081129]/50 bg-[#081129]/5 px-1.5 py-0.5 rounded">
              Base
            </span>
          )}
          {currentLanguage.code === language.code && (
            <span className="text-[#e70d69]">✓</span>
          )}
        </button>
      ))}
    </div>
  );
};

/**
 * Collapsed language row for the mobile drawer — shows only the active
 * language until tapped, then expands the full list inline.
 */
export const LanguageAccordion = ({
  onSelect,
}: { onSelect?: () => void } = {}) => {
  const currentLanguage = useActiveLanguage();
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl bg-white border-[1.5px] border-[#081129]/10 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center gap-3 px-3 py-2.5 text-left"
      >
        <span className="text-lg leading-none">{currentLanguage.flag}</span>
        <span className="text-sm font-semibold text-[#081129] font-[Montserrat] flex-1 truncate">
          {currentLanguage.name}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#081129]/60 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      {expanded && (
        <div className="border-t border-[#081129]/10 bg-[#f7f7f8] p-2">
          <LanguageList
            onSelect={() => {
              setExpanded(false);
              onSelect?.();
            }}
          />
        </div>
      )}
    </div>
  );
};
