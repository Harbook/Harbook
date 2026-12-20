"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Input } from "@/components/ui";
import { useDebounce } from "@/hooks/use-debounce";

export interface SearchInputProps {
  defaultValue?: string;
  className?: string;
  autoFocus?: boolean;
}

export function SearchInput({ defaultValue = "", className, autoFocus }: SearchInputProps) {
  const t = useTranslations();
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const debouncedValue = useDebounce(value, 400);
  const initialRender = useRef(true);

  useEffect(() => {
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }
    const trimmed = debouncedValue.trim();
    if (trimmed.length >= 2) {
      router.replace(`/search?q=${encodeURIComponent(trimmed)}`);
    } else if (trimmed.length === 0 && defaultValue) {
      router.replace("/search");
    }
  }, [debouncedValue, router, defaultValue]);

  return (
    <div className={className}>
      <div className="relative">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t("common.searchPlaceholder")}
          className="pe-9 ps-9"
          autoFocus={autoFocus}
          aria-label={t("common.search")}
        />
        {value && (
          <button
            type="button"
            onClick={() => setValue("")}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent"
            aria-label={t("common.close")}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
