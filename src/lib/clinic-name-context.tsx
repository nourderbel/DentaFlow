"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type ClinicNameContextValue = {
  clinicName: string;
  setClinicName: (name: string) => void;
};

const ClinicNameContext = createContext<ClinicNameContextValue | null>(null);

export function ClinicNameProvider({ clinicName: initialClinicName, children }: { clinicName: string; children: ReactNode }) {
  const [clinicName, setClinicName] = useState(initialClinicName);
  return <ClinicNameContext.Provider value={{ clinicName, setClinicName }}>{children}</ClinicNameContext.Provider>;
}

export function useClinicName() {
  const context = useContext(ClinicNameContext);
  if (!context) throw new Error("Le nom du cabinet est indisponible.");
  return context.clinicName;
}

export function useSetClinicName() {
  const context = useContext(ClinicNameContext);
  if (!context) throw new Error("Le nom du cabinet est indisponible.");
  return context.setClinicName;
}
