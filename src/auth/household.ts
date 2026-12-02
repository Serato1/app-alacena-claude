import { createContext, useContext } from "react";

export const HouseholdContext = createContext<string | null>(null);

export function useHouseholdId(): string {
  const id = useContext(HouseholdContext);
  if (!id) throw new Error("Selecciona un hogar antes de continuar.");
  return id;
}
