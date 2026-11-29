// Normalization used to spot the same donor twice, shared by the import
// preview (browser) and the server-side match check. Pure functions.

export function normalizeEmail(value: string | undefined | null): string {
  return (value ?? "").trim().toLowerCase();
}

function fold(value: string): string {
  try {
    return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  } catch {
    return value;
  }
}

function simplify(value: string | undefined | null): string {
  return fold((value ?? "").toLowerCase())
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Dr. Ana-María  Rivera Jr." and "ana maria rivera" compare equal. */
export function nameKey(first: string | undefined | null, last: string | undefined | null): string {
  const strip = (s: string) =>
    simplify(s)
      .split(" ")
      .filter((w) => w && !["mr", "mrs", "ms", "dr", "jr", "sr", "ii", "iii", "iv"].includes(w))
      .join("");
  return `${strip(first ?? "")}|${strip(last ?? "")}`;
}

export function normalizeZip(value: string | undefined | null): string {
  return (value ?? "").replace(/[^0-9a-zA-Z]/g, "").slice(0, 5).toLowerCase();
}

const STREET_WORDS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", road: "rd", drive: "dr", lane: "ln", boulevard: "blvd",
  court: "ct", place: "pl", circle: "cir", parkway: "pkwy", highway: "hwy", terrace: "ter",
  north: "n", south: "s", east: "e", west: "w", apartment: "apt", suite: "ste", unit: "unit",
};

export function normalizeStreet(value: string | undefined | null): string {
  return simplify(value)
    .split(" ")
    .map((w) => STREET_WORDS[w] ?? w)
    .join(" ");
}
