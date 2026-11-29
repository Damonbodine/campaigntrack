// Column mapping and value cleanup for donor/gift CSV imports.
// Header synonyms cover common exports from Bloomerang, Little Green Light,
// DonorPerfect, Neon, Salesforce NPSP, Givebutter and spreadsheets people
// keep by hand.

export type TargetField =
  | "ignore"
  | "fullName"
  | "firstName"
  | "lastName"
  | "organizationName"
  | "email"
  | "phone"
  | "street"
  | "street2"
  | "city"
  | "state"
  | "zip"
  | "donorType"
  | "externalId"
  | "notes"
  | "giftAmount"
  | "giftDate"
  | "giftType"
  | "checkNumber"
  | "designation"
  | "inKindDescription";

export const TARGET_FIELDS: { value: TargetField; label: string; group: "Donor" | "Gift" | "" }[] = [
  { value: "ignore", label: "Don't import", group: "" },
  { value: "firstName", label: "First name", group: "Donor" },
  { value: "lastName", label: "Last name", group: "Donor" },
  { value: "fullName", label: "Full name (split it)", group: "Donor" },
  { value: "organizationName", label: "Organization", group: "Donor" },
  { value: "email", label: "Email", group: "Donor" },
  { value: "phone", label: "Phone", group: "Donor" },
  { value: "street", label: "Street address", group: "Donor" },
  { value: "street2", label: "Address line 2", group: "Donor" },
  { value: "city", label: "City", group: "Donor" },
  { value: "state", label: "State", group: "Donor" },
  { value: "zip", label: "ZIP / postal code", group: "Donor" },
  { value: "donorType", label: "Donor type", group: "Donor" },
  { value: "externalId", label: "ID in old system", group: "Donor" },
  { value: "notes", label: "Notes", group: "Donor" },
  { value: "giftAmount", label: "Gift amount", group: "Gift" },
  { value: "giftDate", label: "Gift date", group: "Gift" },
  { value: "giftType", label: "Payment method", group: "Gift" },
  { value: "checkNumber", label: "Check / reference #", group: "Gift" },
  { value: "designation", label: "Fund / designation", group: "Gift" },
  { value: "inKindDescription", label: "In-kind description", group: "Gift" },
];

export function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Normalized header -> field. Order matters only for readability.
const SYNONYMS: Record<string, TargetField> = {};
function add(field: TargetField, ...headers: string[]) {
  for (const h of headers) SYNONYMS[normalizeHeader(h)] = field;
}

add("firstName", "First Name", "First", "FirstName", "first_name", "Given Name", "Fname", "Preferred First Name",
  "Primary First Name", "Contact First Name", "Donor First Name", "Nickname First");
add("lastName", "Last Name", "Last", "LastName", "last_name", "Surname", "Family Name", "Lname",
  "Primary Last Name", "Contact Last Name", "Donor Last Name");
add("fullName", "Name", "Full Name", "Donor Name", "Constituent Name", "Contact Name", "Account Name",
  "Sort Name", "Display Name", "Donor", "Constituent", "Addressee", "Primary Addressee");
add("organizationName", "Organization", "Organization Name", "Org Name", "Company", "Company Name", "Employer",
  "org_rec", "ORG_NAME", "Business Name", "Account Organization");
add("email", "Email", "E-mail", "Email Address", "Primary Email", "Primary Email Address", "Pref. email",
  "Preferred Email", "Email 1", "Home Email", "Personal Email", "email_address", "EMAIL", "Contact Email");
add("phone", "Phone", "Phone Number", "Primary Phone", "Primary Phone Number", "Home Phone", "Mobile Phone",
  "Cell", "Cell Phone", "Mobile", "Phone 1", "Pref. phone", "home_phone", "mobile_phone", "business_phone");
add("street", "Address", "Street", "Street Address", "Address 1", "Address Line 1", "Address1", "Street 1",
  "Primary Street", "Primary Address Line 1", "Mailing Street", "Home Street", "ADDRESS", "Billing Street");
add("street2", "Address 2", "Address Line 2", "Address2", "Street 2", "Primary Address Line 2", "ADDRESS2", "Apt", "Suite");
add("city", "City", "Town", "Primary City", "Mailing City", "Home City", "Billing City", "CITY");
add("state", "State", "Province", "State/Province", "Region", "Primary State", "Mailing State", "Home State",
  "Billing State", "ST", "STATE");
add("zip", "Zip", "ZIP Code", "Zipcode", "Postal Code", "Postcode", "Zip/Postal Code", "Primary ZIP Code",
  "Primary Zip", "Mailing Zip", "Mailing Postal Code", "Home Zip", "Billing Zip", "ZIP", "Postal code");
add("donorType", "Type", "Donor Type", "Constituent Type", "Account Type", "Record Type", "donor_type",
  "Is Organization", "Individual/Organization");
add("externalId", "ID", "Donor ID", "Constituent ID", "Account Number", "Account ID", "LGL Constituent ID",
  "Bloomerang ID", "donor_id", "DONOR_ID", "External ID", "Record ID", "Contact ID", "Account Number (ID)");
add("notes", "Notes", "Note", "Comments", "Comment", "Background", "Relationship Notes", "Bio");
add("giftAmount", "Amount", "Gift Amount", "Donation Amount", "Total Amount", "Transaction Amount", "Received Amount",
  "gift_amount", "AMOUNT", "Payment Amount", "Contribution Amount", "Gift", "Donation");
add("giftDate", "Date", "Gift Date", "Donation Date", "Transaction Date", "Received Date", "Payment Date",
  "Close Date", "gift_date", "GIFT_DATE", "Deposit Date", "Date Received");
add("giftType", "Payment Type", "Payment Method", "Method", "Gift Type", "Pay Method", "Tender Type",
  "gift_type", "Transaction Method", "Payment Channel", "Gift Method");
add("checkNumber", "Check Number", "Check #", "Check No", "Check/Ref No.", "Reference", "Reference Number",
  "check_no", "Ref #", "Transaction ID");
add("designation", "Fund", "Designation", "Campaign", "Appeal", "Fund Name", "Gift Fund", "Gift Designation",
  "gl_code", "Solicitation", "Purpose");
add("inKindDescription", "In-Kind Description", "In Kind Description", "Item", "Item Description",
  "Gift Description", "Description");

export function guessField(header: string): TargetField {
  const n = normalizeHeader(header);
  if (SYNONYMS[n]) return SYNONYMS[n];
  // Loose fallbacks for headers like "Spouse Email" or "Billing Postal Code".
  if (n.includes("email")) return "email";
  if (n.includes("phone") || n.includes("mobile")) return "phone";
  if (n.includes("firstname")) return "firstName";
  if (n.includes("lastname") || n.includes("surname")) return "lastName";
  if (n.includes("zip") || n.includes("postal")) return "zip";
  if (n.endsWith("city")) return "city";
  if (n.endsWith("state")) return "state";
  if (n.includes("amount")) return "giftAmount";
  return "ignore";
}

/** Guess a full mapping; a field already claimed by an earlier column is not reused. */
export function guessMapping(headers: string[]): TargetField[] {
  const used = new Set<TargetField>();
  return headers.map((h) => {
    const f = guessField(h);
    if (f === "ignore") return f;
    if (used.has(f)) return "ignore";
    used.add(f);
    return f;
  });
}

// ---------- value cleanup ----------

export function parseAmount(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const negative = /^\(.*\)$/.test(s) || s.startsWith("-");
  const digits = s.replace(/[^0-9.,]/g, "");
  if (!digits) return null;
  // "1.234,56" (European) vs "1,234.56"
  let normalized = digits;
  const lastComma = digits.lastIndexOf(",");
  const lastDot = digits.lastIndexOf(".");
  if (lastComma > lastDot && digits.length - lastComma === 3) {
    normalized = digits.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = digits.replace(/,/g, "");
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function validYmd(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** Dates as US exports write them: 3/14/2025, 03-14-25, 2025-03-14, Mar 14 2025, 14-Mar-2025. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(s);
  if (m) {
    let y = Number(m[3]);
    if (m[3].length === 2) y += y >= 70 ? 1900 : 2000;
    return validYmd(y, Number(m[1]), Number(m[2]));
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s);
  if (m) {
    const month = MONTH_NAMES[m[1].slice(0, 4).toLowerCase()] ?? MONTH_NAMES[m[1].slice(0, 3).toLowerCase()];
    if (month) return validYmd(Number(m[3]), month, Number(m[2]));
  }
  m = /^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{2,4})/.exec(s);
  if (m) {
    const month = MONTH_NAMES[m[2].slice(0, 3).toLowerCase()];
    let y = Number(m[3]);
    if (m[3].length === 2) y += y >= 70 ? 1900 : 2000;
    if (month) return validYmd(y, month, Number(m[1]));
  }
  return null;
}

export type GiftType = "Cash" | "Check" | "CreditCard" | "Stock" | "InKind" | "DAF" | "Wire" | "Other";

export function parseGiftType(raw: string, hasCheckNumber: boolean): GiftType {
  const s = raw.trim().toLowerCase();
  if (!s) return hasCheckNumber ? "Check" : "Other";
  if (s.includes("in kind") || s.includes("in-kind") || s.includes("inkind") || s.includes("non-cash")) return "InKind";
  if (s.includes("check") || s.includes("cheque")) return "Check";
  if (s.includes("credit") || s.includes("card") || s.includes("visa") || s.includes("mastercard") || s.includes("amex") ||
    s.includes("discover") || s.includes("stripe") || s.includes("paypal") || s.includes("online")) return "CreditCard";
  if (s.includes("stock") || s.includes("securit") || s.includes("share")) return "Stock";
  if (s.includes("daf") || s.includes("donor advised") || s.includes("donor-advised") || s.includes("fidelity") ||
    s.includes("schwab")) return "DAF";
  if (s.includes("wire") || s.includes("ach") || s.includes("eft") || s.includes("bank") || s.includes("transfer")) return "Wire";
  if (s.includes("cash")) return "Cash";
  return "Other";
}

export type DonorType = "Individual" | "Corporation" | "Foundation" | "Organization" | "Anonymous";

export function parseDonorType(raw: string, hasOrgOnly: boolean): DonorType {
  const s = raw.trim().toLowerCase();
  if (s.includes("foundation")) return "Foundation";
  if (s.includes("corp") || s.includes("business") || s.includes("company")) return "Corporation";
  if (s.includes("org") || s === "yes" || s === "true") return "Organization";
  if (s.includes("anon")) return "Anonymous";
  if (s.includes("indiv") || s.includes("person") || s.includes("household")) return "Individual";
  return hasOrgOnly ? "Organization" : "Individual";
}

/** "Rivera, Ana M." or "Dr. Ana M. Rivera" -> first/last. */
export function splitFullName(raw: string): { firstName: string; lastName: string } {
  const s = raw.trim().replace(/\s+/g, " ");
  if (!s) return { firstName: "", lastName: "" };
  if (s.includes(",")) {
    const [last, rest] = s.split(",", 2);
    const first = (rest ?? "").trim().split(" ")[0] ?? "";
    return { firstName: first, lastName: last.trim() };
  }
  const words = s.split(" ").filter((w) => !/^(mr|mrs|ms|miss|dr|rev)\.?$/i.test(w));
  const suffixes = /^(jr|sr|ii|iii|iv|phd|md)\.?$/i;
  while (words.length > 2 && suffixes.test(words[words.length - 1])) words.pop();
  if (words.length === 1) return { firstName: words[0], lastName: "" };
  return { firstName: words[0], lastName: words[words.length - 1] };
}

const EMAIL_RE = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]+$/;
export function looksLikeEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}
