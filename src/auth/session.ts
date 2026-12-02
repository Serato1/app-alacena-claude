import { createContext, useContext } from "react";

export type HouseholdInfo = { id: string; name: string; owner_id: string };
export type SessionUI = {
  email: string;
  households: HouseholdInfo[];
  activeId: string;
  switchTo: (id: string) => void;
  openManage: () => void;
  signOut: () => void;
};

export const SessionUIContext = createContext<SessionUI | null>(null);
export function useSessionUI(): SessionUI {
  const v = useContext(SessionUIContext);
  if (!v) throw new Error("SessionUIContext no disponible");
  return v;
}
