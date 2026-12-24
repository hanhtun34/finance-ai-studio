import React from 'react';
import { BottomSheet } from './UI';
import { MSym } from './MSym';
import { THEMES, ThemeDefinition, ThemeId, normalizeThemeId } from '../utils/themes';
import { AppLanguage, getText } from '../i18n/translations';

const ThemeSwatchCard: React.FC<{
  theme: ThemeDefinition;
  selected: boolean;
  lang: AppLanguage;
  onSelect: (id: ThemeId) => void;
}> = ({ theme, selected, lang, onSelect }) => {
  const p = theme.preview;
  const label = lang === 'en' ? theme.nameEn : theme.nameMy;
  const desc = lang === 'en' ? theme.descEn : theme.descMy;

  return (
    <button
      type="button"
      onClick={() => onSelect(theme.id)}
      aria-pressed={selected}
      className={`w-full rounded-2xl border p-2.5 text-left transition-all flex flex-col gap-2 min-w-0 ${
        selected
          ? 'border-cyan-400 bg-cyan-400/10 ring-1 ring-cyan-400/40'
          : 'border-slate-400/15 bg-[#16243D] hover:border-cyan-400/40'
      }`}
    >
      {/* Live Mini UI Preview Swatch */}
      <div
        className="w-full h-16 rounded-xl p-2 flex flex-col justify-between overflow-hidden border"
        style={{ background: p.bg, borderColor: p.border }}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 min-w-0">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: p.accent }}
            />
            <span
              className="h-1.5 w-10 rounded-full opacity-80"
              style={{ backgroundColor: p.text }}
            />
          </div>
          <span
            className="h-3 w-7 rounded-md shrink-0"
            style={{ backgroundColor: p.accent }}
          />
        </div>

        <div
          className="rounded-lg px-2 py-1.5 flex items-center justify-between gap-1 border"
          style={{
            backgroundColor: p.card,
            borderColor: p.border,
          }}
        >
          <span className="h-1.5 w-9 rounded-full" style={{ backgroundColor: p.muted }} />
          <div className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.positive }} />
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.negative }} />
          </div>
        </div>
      </div>

      {/* Label + check indicator */}
      <div className="flex items-start justify-between gap-2 min-w-0 px-0.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#E8EFF8] leading-snug break-words">
            {label}
          </div>
          <div className="text-[11px] text-[#9BB0C9] leading-tight mt-0.5 break-words">
            {desc}
          </div>
        </div>
        {selected && (
          <span
            className="h-5 w-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 bg-cyan-400 text-[#061220]"
            aria-hidden="true"
          >
            <MSym name="check" size={14} />
          </span>
        )}
      </div>
    </button>
  );
};

export const ThemePickerSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  currentThemeId: string | undefined;
  lang: AppLanguage;
  onSelectTheme: (id: ThemeId) => void;
}> = ({ open, onClose, currentThemeId, lang, onSelectTheme }) => {
  const activeId = normalizeThemeId(currentThemeId);
  const darkThemes = THEMES.filter((t) => t.mode === 'dark');
  const lightThemes = THEMES.filter((t) => t.mode === 'light');
  const autoThemes = THEMES.filter((t) => t.mode === 'system');

  const handleSelect = (id: ThemeId) => {
    onSelectTheme(id);
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={getText(lang, 'theme')} maxWidthClass="max-w-lg">
      <div className="space-y-4">
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9BB0C9] px-1">
            <MSym name="dark_mode" size={15} className="text-cyan-300" />
            <span>{getText(lang, 'themeDarkGroup')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {darkThemes.map((theme) => (
              <ThemeSwatchCard
                key={theme.id}
                theme={theme}
                selected={activeId === theme.id}
                lang={lang}
                onSelect={handleSelect}
              />
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9BB0C9] px-1">
            <MSym name="light_mode" size={15} className="text-cyan-300" />
            <span>{getText(lang, 'themeLightGroup')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {lightThemes.map((theme) => (
              <ThemeSwatchCard
                key={theme.id}
                theme={theme}
                selected={activeId === theme.id}
                lang={lang}
                onSelect={handleSelect}
              />
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9BB0C9] px-1">
            <MSym name="brightness_auto" size={15} className="text-cyan-300" />
            <span>{getText(lang, 'themeAutoGroup')}</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {autoThemes.map((theme) => (
              <ThemeSwatchCard
                key={theme.id}
                theme={theme}
                selected={activeId === theme.id}
                lang={lang}
                onSelect={handleSelect}
              />
            ))}
          </div>
        </section>
      </div>
    </BottomSheet>
  );
};
