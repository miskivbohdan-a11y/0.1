import type { SignLanguage, SpokenLanguage } from '@/lib/engine-types';
import { AUTO } from '@/lib/languages';
import { useApp, useSignLanguage, useSpokenLanguage } from '@/state/app-state';
import { Select } from './ui';

type Props = { label: string; value: string; onChange: (id: string) => void; disabled?: boolean };

function VariantSelect({ language, disabled }: { language: string; disabled?: boolean }) {
  const { settings, updateSettings, languages } = useApp();
  const pack = [...languages.spoken, ...languages.sign].find((l) => l.id === language);
  if (!pack || pack.variants.length < 2) return null;
  return (
    <Select
      label={`Region for ${pack.name}`}
      hideLabel
      disabled={disabled}
      value={settings.variants[language] ?? ''}
      onChange={(event) => {
        const { [language]: _, ...others } = settings.variants;
        const chosen = event.target.value;
        updateSettings({ variants: chosen ? { ...others, [language]: chosen } : others });
      }}
    >
      <option value="">Any region</option>
      {pack.variants.map((variant) => (
        <option key={variant.id} value={variant.id}>
          {variant.name}
        </option>
      ))}
    </Select>
  );
}

/** The main languages first, everything else below. The order comes from the language packs. */
function Grouped<L extends SpokenLanguage | SignLanguage>({
  languages,
  name,
}: {
  languages: L[];
  name: (language: L) => string;
}) {
  const options = (group: L[]) =>
    group.map((language) => (
      <option key={language.id} value={language.id}>
        {name(language)}
      </option>
    ));
  const main = languages.filter((language) => language.priority < 100);
  const more = languages.filter((language) => language.priority >= 100);
  if (main.length === 0 || more.length === 0) return options(languages);
  return (
    <>
      <optgroup label="Main languages">{options(main)}</optgroup>
      <optgroup label="More languages">{options(more)}</optgroup>
    </>
  );
}

export function SpokenSelect({ allowAuto, ...props }: Props & { allowAuto?: boolean }) {
  const { languages } = useApp();
  return (
    <div className="pane-languages">
      <Select
        label={props.label}
        hideLabel
        disabled={props.disabled}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      >
        {allowAuto && <option value={AUTO}>Detect automatically</option>}
        <Grouped
          languages={languages.spoken}
          name={({ name, endonym }) => (endonym === name ? name : `${name} · ${endonym}`)}
        />
      </Select>
      <VariantSelect language={props.value} disabled={props.disabled} />
    </div>
  );
}

export function SignSelect(props: Props) {
  const { languages } = useApp();
  return (
    <div className="pane-languages">
      <Select
        label={props.label}
        hideLabel
        disabled={props.disabled}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      >
        <Grouped
          languages={languages.sign}
          name={({ name, abbreviation }) => `${name} (${abbreviation})`}
        />
      </Select>
      <VariantSelect language={props.value} disabled={props.disabled} />
    </div>
  );
}

export function useLanguageNames() {
  const spoken = useApp().languages.spoken;
  return (id: string | null) => spoken.find((l) => l.id === id)?.name ?? id ?? 'Unknown language';
}

export { useSignLanguage, useSpokenLanguage };
