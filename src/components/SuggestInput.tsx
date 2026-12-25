'use client';

import { useId, useState } from 'react';
import { normKey } from '@/lib/catalog/normKey';

/** Best matches first: starts with what was typed, then contains every typed word. */
export function matchOptions(options: string[], typed: string, max = 8): string[] {
  const t = normKey(typed);
  if (!t) return options.slice(0, max);
  const words = t.split(' ').map((w) => (w.length > 4 ? w.replace(/^ال/, '') : w));
  const scored = options.map((o) => [o, normKey(o)] as const).filter(([, n]) => words.every((w) => n.includes(w)));
  return scored.sort((a, b) => Number(b[1].startsWith(t)) - Number(a[1].startsWith(t))).map(([o]) => o).slice(0, max);
}

interface Props {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  /** An option was chosen from the list. */
  onPick?: (v: string) => void;
  placeholder?: string;
  hint?: string;
  busy?: boolean;
  maxLength: number;
  name?: string;
  autoFocus?: boolean;
}

/** Text box that suggests while typing. Anything can still be typed. */
export function SuggestInput({ label, value, options, onChange, onPick, placeholder, hint, busy, maxLength, name, autoFocus }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const found = matchOptions(options, value).filter((o) => o !== value);
  const shown = open && (found.length > 0 || busy);

  const pick = (o: string) => { onChange(o); setOpen(false); setAt(-1); onPick?.(o); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setAt((i) => (e.key === 'ArrowDown' ? Math.min(i + 1, found.length - 1) : Math.max(i - 1, -1)));
    } else if (e.key === 'Enter' && shown && at >= 0) {
      e.preventDefault();
      pick(found[at]);
    } else if (e.key === 'Escape' && shown) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="field-label">{label}</label>
      {hint && <p className="text-sm text-muted">{hint}</p>}
      <input
        id={id}
        name={name}
        role="combobox"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setAt(-1); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={key}
        className="field mt-1.5"
      />
      <ul id={`${id}-list`} role="listbox" aria-label={label} hidden={!shown} className="absolute inset-x-0 z-10 mt-1 max-h-72 overflow-y-auto rounded-md border-2 border-pen bg-paper py-1">
        {found.map((o, i) => (
          <li
            key={o}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === at}
            // Before blur, so the tap is not lost.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => pick(o)}
            className={`flex min-h-11 cursor-pointer items-center px-4 hover:bg-pen-soft ${i === at ? 'bg-pen-soft' : ''}`}
          >
            {o}
          </li>
        ))}
        {busy && <li role="option" aria-selected={false} aria-disabled="true" className="px-4 py-2 text-sm text-muted">بنجيبلك اقتراحات أكتر...</li>}
      </ul>
    </div>
  );
}
