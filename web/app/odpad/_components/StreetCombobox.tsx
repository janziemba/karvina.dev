'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { PARTS } from '../_data/harmonogram';
import { entryLabel, searchEntries, type StreetEntry } from '../_lib/hledani';

type Props = {
  entries: StreetEntry[];
  selected: StreetEntry | null;
  onSelect: (entry: StreetEntry) => void;
};

/**
 * The street field with suggestions (the ARIA "combobox with a list" pattern): arrows move through the suggestions, Enter
 * picks one, Escape closes the list. Typing "zizkova" finds "Žižkova"; typing a part ("mizerov") offers the whole part.
 */
export default function StreetCombobox({ entries, selected, onSelect }: Props) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  // while the visitor is not typing, the field shows the chosen street
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => (typing ? searchEntries(entries, query, 8) : []), [entries, query, typing]);
  const shown = open && typing && query.trim() !== '';
  const value = typing ? query : selected ? entryLabel(selected) : '';
  const optionId = (i: number) => `${listId}-o${i}`;

  function pick(entry: StreetEntry) {
    onSelect(entry);
    setTyping(false);
    setOpen(false);
    setQuery('');
  }

  return (
    <div className="relative">
      <label htmlFor={`${listId}-input`} className="font-sans-semibold text-base text-ink">
        Vaše ulice
      </label>
      <div className="relative mt-1.5">
        <Search size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
        <input
          ref={inputRef}
          id={`${listId}-input`}
          type="text"
          role="combobox"
          aria-expanded={shown && results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown && results.length > 0 ? optionId(active) : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder="Začněte psát, třeba Mickiewiczova"
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setTyping(true);
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onBlur={() => {
            setOpen(false);
            setTyping(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, Math.max(results.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter' && shown && results[active]) {
              e.preventDefault();
              pick(results[active]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          className="h-13 w-full rounded-xl border border-line-strong bg-surface pr-4 pl-12 font-sans text-base text-ink placeholder:text-field"
        />
      </div>

      {shown && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Návrhy ulic"
          className="absolute z-20 mt-1.5 max-h-80 w-full overflow-auto rounded-xl border border-line-strong bg-surface py-1 shadow-lg"
        >
          {results.map((entry, i) => (
            <li
              key={entry.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: the field loses focus first and would close the list before a click lands
              onMouseDown={(e) => {
                e.preventDefault();
                pick(entry);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-2 ${i === active ? 'bg-blue-50' : ''}`}
            >
              <span className="min-w-0">
                <span className="font-sans-medium text-base text-ink">
                  {entry.kind === 'part' ? `Celá část ${entry.name}` : entry.name}
                </span>
                {entry.segment && <span className="block font-sans text-sm text-ink-3">{entry.segment}</span>}
              </span>
              {entry.kind === 'street' && <span className="shrink-0 font-sans text-sm text-ink-3">{PARTS[entry.part]}</span>}
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-4 py-3 font-sans text-base text-ink-2" role="option" aria-selected="false">
              Takovou ulici nemáme. Zkuste název městské části (Mizerov, Ráj, Hranice…): u ní najdete aspoň termíny
              kontejnerů.
            </li>
          )}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">
        {shown ? `Nalezeno ${results.length} návrhů` : ''}
      </p>
    </div>
  );
}
