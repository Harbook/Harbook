"use client";

import { useState } from "react";
import { ItemGrid, PreviewModal, type MarketItem } from "@/components/marketplace";

export interface MarketplaceBrowserProps {
  items: MarketItem[];
}

/**
 * Client shell for the public storefront grid. The preview action opens a real
 * modal instead of logging to the console, while the page itself stays a server
 * component so it can keep its metadata and direct data access.
 */
export function MarketplaceBrowser({ items }: MarketplaceBrowserProps) {
  const [preview, setPreview] = useState<MarketItem | null>(null);

  return (
    <>
      <ItemGrid items={items} onPreview={setPreview} />
      <PreviewModal
        item={preview}
        open={preview !== null}
        onOpenChange={(open) => !open && setPreview(null)}
      />
    </>
  );
}
