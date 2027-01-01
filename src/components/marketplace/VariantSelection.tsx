"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

const Selection = createContext<[string, (id: string) => void] | null>(null);

/** The price chips and purchase form must always refer to the same option. */
export function VariantSelection({ initialId, children }: { initialId: string; children: ReactNode }) {
  const selection = useState(initialId);
  return <Selection.Provider value={selection}>{children}</Selection.Provider>;
}

export function useVariantSelection() {
  const value = useContext(Selection);
  if (!value) throw new Error("Missing product variant selection");
  return value;
}
