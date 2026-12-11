import { useEffect, useRef, useState } from 'react';
import { Search, Loader2 } from 'lucide-react';
import type { WikiSearchResult } from '../../shared/types';

interface WikiAutocompleteInputProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

export function WikiAutocompleteInput({
  id,
  label,
  placeholder,
  value,
  disabled,
  onChange,
}: WikiAutocompleteInputProps) {
  const [localValue, setLocalValue] = useState(value);
  const [results, setResults] = useState<WikiSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (disabled) return;
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const q = localValue.trim();
    if (q.length < 2) {
      setResults([]);
      setIsOpen(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/wiki/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { results?: WikiSearchResult[] };
        setResults(data.results ?? []);
        setActiveIndex(-1);
        setIsOpen(true);
      } catch {
        // Ignore abort/network race
      } finally {
        setIsLoading(false);
      }
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [localValue, disabled]);

  const handleSelect = (title: string) => {
    skipNextFetchRef.current = true;
    setLocalValue(title);
    onChange(title);
    setResults([]);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="block text-xs font-medium text-[#9E988E] mb-1.5"
      >
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9E988E]"
          aria-hidden="true"
        />
        <input
          id={id}
          type="text"
          value={localValue}
          disabled={disabled}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => {
            if (results.length > 0 && !disabled) setIsOpen(true);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setLocalValue(next);
            onChange(next);
          }}
          onKeyDown={(e) => {
            if (!isOpen || results.length === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % results.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
            } else if (e.key === 'Enter' && activeIndex >= 0) {
              e.preventDefault();
              handleSelect(results[activeIndex].title);
            } else if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          className="w-full h-11 pl-9 pr-9 bg-[#121216] border border-[#F2EFE9]/12 rounded-md text-sm text-[#F2EFE9] placeholder:text-[#9E988E]/60 focus:outline-none focus:border-[#E59A38] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        />
        {isLoading && (
          <Loader2
            className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#E59A38] animate-spin"
            aria-hidden="true"
          />
        )}
      </div>

      {isOpen && results.length > 0 && !disabled && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1.5 w-full max-h-60 overflow-y-auto bg-[#1B1B22] border border-[#F2EFE9]/15 rounded-md shadow-xl divide-y divide-[#F2EFE9]/6"
        >
          {results.map((item, idx) => (
            <li key={item.title} role="option" aria-selected={idx === activeIndex}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(item.title);
                }}
                className={`w-full text-left px-3.5 py-2.5 transition-colors ${
                  idx === activeIndex
                    ? 'bg-[#E59A38]/15 text-[#F2EFE9]'
                    : 'hover:bg-[#F2EFE9]/5 text-[#F2EFE9]'
                }`}
              >
                <div className="text-sm font-medium truncate">{item.title}</div>
                {item.description && (
                  <div className="text-xs text-[#9E988E] truncate mt-0.5">
                    {item.description}
                  </div>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
