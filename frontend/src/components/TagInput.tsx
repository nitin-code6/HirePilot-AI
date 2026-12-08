import React, { useState } from 'react';
import { X } from 'lucide-react';

interface TagInputProps {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  max?: number;
}

/** Type a word and press Enter (or comma) to add it; click × to remove. */
export const TagInput: React.FC<TagInputProps> = ({ id, value, onChange, placeholder, max = 12 }) => {
  const [draft, setDraft] = useState('');

  const add = (raw: string) => {
    const items = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const next = [...value];
    items.forEach((item) => {
      if (next.length < max && !next.some((v) => v.toLowerCase() === item.toLowerCase())) next.push(item);
    });
    onChange(next);
    setDraft('');
  };

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2 py-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
      {value.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-lg bg-brand-50 border border-brand-200 px-2 py-1 text-sm text-brand-800">
          {tag}
          <button type="button" onClick={() => onChange(value.filter((v) => v !== tag))}
            className="text-brand-600 hover:text-brand-900" aria-label={`Remove ${tag}`}>
            <X className="w-3.5 h-3.5" />
          </button>
        </span>
      ))}
      {value.length < max && (
        <input
          id={id}
          value={draft}
          onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); if (draft.trim()) add(draft); }
            if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={value.length ? 'Add another…' : placeholder}
          className="min-w-[8rem] flex-1 border-0 bg-transparent px-1 py-0.5 text-sm text-stone-900 placeholder-stone-400 focus:outline-none"
        />
      )}
    </div>
  );
};
