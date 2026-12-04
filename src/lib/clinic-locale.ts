export type ClinicLocaleSettings = {
  country: string;
  currency: string;
  dateFormat: string;
  phoneMask: string;
  cinLength: string;
  taxProfile: string;
};

const countryDefaults: Record<string, Omit<ClinicLocaleSettings, "country" | "taxProfile">> = {
  tunisie: { currency: "TND — Dinar tunisien", dateFormat: "DD/MM/YYYY", phoneMask: "+216 XX XXX XXX", cinLength: "8" },
  tunisia: { currency: "TND — Dinar tunisien", dateFormat: "DD/MM/YYYY", phoneMask: "+216 XX XXX XXX", cinLength: "8" },
  algerie: { currency: "DZD — Dinar algérien", dateFormat: "DD/MM/YYYY", phoneMask: "+213 XX XX XX XX", cinLength: "" },
  algeria: { currency: "DZD — Dinar algérien", dateFormat: "DD/MM/YYYY", phoneMask: "+213 XX XX XX XX", cinLength: "" },
  maroc: { currency: "MAD — Dirham marocain", dateFormat: "DD/MM/YYYY", phoneMask: "+212 XX XX XX XX", cinLength: "" },
  morocco: { currency: "MAD — Dirham marocain", dateFormat: "DD/MM/YYYY", phoneMask: "+212 XX XX XX XX", cinLength: "" },
  france: { currency: "EUR — Euro", dateFormat: "DD/MM/YYYY", phoneMask: "+33 X XX XX XX XX", cinLength: "" },
  "etats-unis": { currency: "USD — Dollar américain", dateFormat: "MM/DD/YYYY", phoneMask: "+1 (XXX) XXX-XXXX", cinLength: "" },
  "united-states": { currency: "USD — Dollar américain", dateFormat: "MM/DD/YYYY", phoneMask: "+1 (XXX) XXX-XXXX", cinLength: "" },
};

export function getClinicLocaleDefaults(country: string): ClinicLocaleSettings {
  const normalized = country.trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const defaults = countryDefaults[normalized] ?? {
    currency: "",
    dateFormat: "DD/MM/YYYY",
    phoneMask: "",
    cinLength: "",
  };
  return {
    country: country.trim(),
    ...defaults,
    taxProfile: "Non configuré — définir avec votre comptable",
  };
}
