// Letter building shared by the print pages (browser) and the email sender
// (Convex). Pure functions only: no Convex or React imports, so both sides
// render exactly the same words.

export type OrgSettingsFields = {
  legalName?: string;
  ein?: string;
  street?: string;
  city?: string;
  state?: string;
  zip?: string;
  phone?: string;
  website?: string;
  signerName?: string;
  signerTitle?: string;
  replyToEmail?: string;
  ackSubject?: string;
  ackTemplate?: string;
  noGoodsText?: string;
  quidProQuoText?: string;
  inKindText?: string;
  receiptFooter?: string;
  statementSubject?: string;
  statementTemplate?: string;
  fiscalYearStartMonth?: number;
  upgradeThreshold?: number;
};

export type ResolvedSettings = {
  legalName: string;
  ein: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  website: string;
  signerName: string;
  signerTitle: string;
  replyToEmail: string;
  ackSubject: string;
  ackTemplate: string;
  noGoodsText: string;
  quidProQuoText: string;
  inKindText: string;
  receiptFooter: string;
  statementSubject: string;
  statementTemplate: string;
  fiscalYearStartMonth: number;
  upgradeThreshold: number;
  isConfigured: boolean;
};

export const LETTER_DEFAULTS = {
  ackSubject: "Thank you for your gift to {{orgName}}",
  ackTemplate: [
    "Dear {{salutation}},",
    "Thank you for your generous gift of {{giftDescription}}, received on {{giftDate}}, in support of {{campaign}}.",
    "Gifts like yours are what make our work possible. We are grateful to have you with us, and we look forward to sharing what your support helps us accomplish.",
    "With gratitude,",
  ].join("\n\n"),
  noGoodsText: "No goods or services were provided in exchange for this contribution.",
  quidProQuoText:
    "In exchange for this contribution you received {{goodsDescription}}, with an estimated fair market value of {{goodsValue}}. The amount of your contribution that is deductible for federal income tax purposes is limited to the amount by which your contribution exceeds the value of the goods or services provided ({{netAmount}}).",
  inKindText:
    "We acknowledge receipt of the following donated item(s): {{itemDescription}}. No goods or services were provided in exchange for this contribution. We do not place a value on donated items.",
  receiptFooter:
    "{{orgName}} is a tax-exempt organization under Section 501(c)(3) of the Internal Revenue Code. {{einLine}} Please keep this letter for your records.",
  statementSubject: "Your {{taxYear}} giving statement from {{orgName}}",
  statementTemplate: [
    "Dear {{salutation}},",
    "Thank you for your generosity in {{taxYear}}. Below is a record of the gifts we received from you between January 1 and December 31, {{taxYear}}.",
    "Your gifts in {{taxYear}} total {{yearTotal}}.",
    "With gratitude,",
  ].join("\n\n"),
} as const;

export const MERGE_FIELDS: { key: string; label: string; scope: "all" | "gift" | "statement" }[] = [
  { key: "salutation", label: "Greeting name (household or first name)", scope: "all" },
  { key: "formalSalutation", label: "Formal salutation", scope: "all" },
  { key: "firstName", label: "First name", scope: "all" },
  { key: "lastName", label: "Last name", scope: "all" },
  { key: "fullName", label: "Full name", scope: "all" },
  { key: "orgName", label: "Your organization", scope: "all" },
  { key: "signerName", label: "Signer name", scope: "all" },
  { key: "signerTitle", label: "Signer title", scope: "all" },
  { key: "ein", label: "EIN", scope: "all" },
  { key: "amount", label: "Gift amount", scope: "gift" },
  { key: "giftDescription", label: "Amount, or item for in-kind gifts", scope: "gift" },
  { key: "giftDate", label: "Gift date", scope: "gift" },
  { key: "campaign", label: "Campaign", scope: "gift" },
  { key: "designation", label: "Designation", scope: "gift" },
  { key: "taxYear", label: "Statement year", scope: "statement" },
  { key: "yearTotal", label: "Year total", scope: "statement" },
  { key: "giftCount", label: "Number of gifts", scope: "statement" },
];

function str(value: string | undefined): string {
  return (value ?? "").trim();
}

export function resolveSettings(raw: OrgSettingsFields | null | undefined): ResolvedSettings {
  const s = raw ?? {};
  const pick = (value: string | undefined, fallback: string) => {
    const v = str(value);
    return v ? v : fallback;
  };
  const month = s.fiscalYearStartMonth;
  return {
    legalName: str(s.legalName),
    ein: str(s.ein),
    street: str(s.street),
    city: str(s.city),
    state: str(s.state),
    zip: str(s.zip),
    phone: str(s.phone),
    website: str(s.website),
    signerName: str(s.signerName),
    signerTitle: str(s.signerTitle),
    replyToEmail: str(s.replyToEmail),
    ackSubject: pick(s.ackSubject, LETTER_DEFAULTS.ackSubject),
    ackTemplate: pick(s.ackTemplate, LETTER_DEFAULTS.ackTemplate),
    noGoodsText: pick(s.noGoodsText, LETTER_DEFAULTS.noGoodsText),
    quidProQuoText: pick(s.quidProQuoText, LETTER_DEFAULTS.quidProQuoText),
    inKindText: pick(s.inKindText, LETTER_DEFAULTS.inKindText),
    receiptFooter: pick(s.receiptFooter, LETTER_DEFAULTS.receiptFooter),
    statementSubject: pick(s.statementSubject, LETTER_DEFAULTS.statementSubject),
    statementTemplate: pick(s.statementTemplate, LETTER_DEFAULTS.statementTemplate),
    fiscalYearStartMonth:
      typeof month === "number" && month >= 1 && month <= 12 ? Math.floor(month) : 1,
    upgradeThreshold:
      typeof s.upgradeThreshold === "number" && s.upgradeThreshold > 0 ? s.upgradeThreshold : 1000,
    isConfigured: Boolean(str(s.legalName) && str(s.signerName)),
  };
}

// ---------- formatting ----------

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2025-03-14" -> "March 14, 2025" without time zone drift. */
export function formatLongDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return iso;
  return `${month} ${Number(m[3])}, ${m[1]}`;
}

/** 1250 -> "$1,250.00". Manual so it does not depend on Intl support. */
export function formatMoney(amount: number): string {
  const negative = amount < 0;
  const fixed = Math.abs(Math.round(amount * 100) / 100).toFixed(2);
  const [whole, cents] = fixed.split(".");
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}$${withCommas}.${cents}`;
}

/** Replace {{field}} tokens. Unknown tokens stay visible so typos get noticed. */
export function fillTemplate(template: string, fields: Record<string, string>): string {
  return template
    .replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (match, key: string) =>
      Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : match
    )
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([.,])/g, "$1");
}

function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

// ---------- inputs ----------

export type LetterDonor = {
  firstName: string;
  lastName: string;
  organizationName?: string;
  donorType: string;
  street?: string;
  city?: string;
  state?: string;
  zip?: string;
};

export type LetterHousehold = {
  name: string;
  formalSalutation?: string;
  informalSalutation?: string;
} | null;

export type LetterGift = {
  amount: number;
  giftDate: string;
  giftType: string;
  checkNumber?: string;
  inKindDescription?: string;
  designation?: string;
  goodsServicesValue?: number;
  goodsServicesDescription?: string;
};

const GIFT_TYPE_LABELS: Record<string, string> = {
  Cash: "Cash",
  Check: "Check",
  CreditCard: "Credit card",
  Stock: "Stock",
  InKind: "In-kind",
  DAF: "Donor-advised fund",
  Wire: "Wire / ACH",
  Other: "Other",
};

export function giftTypeLabel(type: string): string {
  return GIFT_TYPE_LABELS[type] ?? type;
}

export function isInKind(gift: { giftType: string }): boolean {
  return gift.giftType === "InKind";
}

export type OrgBlock = {
  name: string;
  addressLines: string[];
  contactLine: string;
};

export type Letter = {
  kind: "acknowledgment" | "statement";
  date: string;
  org: OrgBlock;
  recipientLines: string[];
  subject: string;
  body: string[];
  disclosure: string;
  footer: string;
  signerName: string;
  signerTitle: string;
  // Gift details box (acknowledgment) or ledger (statement)
  details: { label: string; value: string }[];
  ledger: StatementLine[];
  ledgerTotals: { gifts: string; goods: string; net: string } | null;
};

export type StatementLine = {
  date: string;
  description: string;
  method: string;
  amount: string;
  goods: string;
};

function orgBlock(s: ResolvedSettings): OrgBlock {
  const cityLine = [s.city, [s.state, s.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    name: s.legalName || "Your Organization",
    addressLines: [s.street, cityLine].filter(Boolean),
    contactLine: [s.phone, s.website].filter(Boolean).join("  ·  "),
  };
}

function personFields(
  donor: LetterDonor,
  household: LetterHousehold
): { firstName: string; lastName: string; fullName: string; salutation: string; formalSalutation: string } {
  const firstName = str(donor.firstName);
  const lastName = str(donor.lastName);
  const fullName = `${firstName} ${lastName}`.trim();
  const isOrg = donor.donorType !== "Individual" && donor.donorType !== "Anonymous" && str(donor.organizationName);
  let salutation = firstName || fullName || "Friend";
  let formalSalutation = fullName || "Friend";
  if (isOrg) {
    salutation = firstName || str(donor.organizationName) || "Friend";
    formalSalutation = str(donor.organizationName) || fullName;
  }
  if (household) {
    if (str(household.informalSalutation)) salutation = str(household.informalSalutation);
    if (str(household.formalSalutation)) formalSalutation = str(household.formalSalutation);
  }
  return { firstName, lastName, fullName, salutation, formalSalutation };
}

function recipientLines(donor: LetterDonor, household: LetterHousehold): string[] {
  const p = personFields(donor, household);
  const lines: string[] = [];
  const isOrg = donor.donorType !== "Individual" && str(donor.organizationName);
  if (household && str(household.formalSalutation)) lines.push(str(household.formalSalutation));
  else if (p.fullName) lines.push(p.fullName);
  if (isOrg && str(donor.organizationName) !== lines[0]) lines.push(str(donor.organizationName));
  if (str(donor.street)) lines.push(str(donor.street));
  const cityLine = [str(donor.city), [str(donor.state), str(donor.zip)].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  if (cityLine) lines.push(cityLine);
  return lines;
}

function commonFields(s: ResolvedSettings, donor: LetterDonor, household: LetterHousehold) {
  const p = personFields(donor, household);
  return {
    ...p,
    orgName: s.legalName || "Our organization",
    signerName: s.signerName,
    signerTitle: s.signerTitle,
    ein: s.ein,
    einLine: s.ein ? `EIN: ${s.ein}.` : "",
  };
}

function giftDescription(gift: LetterGift): string {
  if (isInKind(gift)) return str(gift.inKindDescription) || "donated item(s)";
  return formatMoney(gift.amount);
}

function goodsValue(gift: LetterGift): number {
  return gift.goodsServicesValue && gift.goodsServicesValue > 0 ? gift.goodsServicesValue : 0;
}

// ---------- acknowledgment ----------

export function buildAcknowledgment(input: {
  settings: ResolvedSettings;
  donor: LetterDonor;
  household: LetterHousehold;
  gift: LetterGift;
  campaignName: string;
  today: string;
}): Letter {
  const { settings: s, donor, household, gift } = input;
  const base = commonFields(s, donor, household);
  const desc = giftDescription(gift);
  const fields: Record<string, string> = {
    ...base,
    amount: desc,
    giftDescription: desc,
    giftDate: formatLongDate(gift.giftDate),
    campaign: str(input.campaignName) || "our mission",
    designation: str(gift.designation),
    taxYear: gift.giftDate.slice(0, 4),
    yearTotal: "",
    giftCount: "1",
  };

  let disclosure: string;
  if (isInKind(gift)) {
    disclosure = fillTemplate(s.inKindText, { ...fields, itemDescription: desc });
  } else if (goodsValue(gift) > 0) {
    const g = goodsValue(gift);
    disclosure = fillTemplate(s.quidProQuoText, {
      ...fields,
      goodsDescription: str(gift.goodsServicesDescription) || "goods or services",
      goodsValue: formatMoney(g),
      netAmount: formatMoney(Math.max(0, gift.amount - g)),
    });
  } else {
    disclosure = fillTemplate(s.noGoodsText, fields);
  }

  const details: { label: string; value: string }[] = [
    { label: "Date received", value: formatLongDate(gift.giftDate) },
    isInKind(gift)
      ? { label: "Item(s) donated", value: desc }
      : { label: "Amount", value: formatMoney(gift.amount) },
    { label: "Method", value: giftTypeLabel(gift.giftType) + (gift.checkNumber ? ` #${gift.checkNumber}` : "") },
  ];
  if (str(gift.designation)) details.push({ label: "Designation", value: str(gift.designation) });
  if (!isInKind(gift) && goodsValue(gift) > 0) {
    details.push({ label: "Goods/services received", value: formatMoney(goodsValue(gift)) });
  }

  return {
    kind: "acknowledgment",
    date: formatLongDate(input.today),
    org: orgBlock(s),
    recipientLines: recipientLines(donor, household),
    subject: fillTemplate(s.ackSubject, fields),
    body: paragraphs(fillTemplate(s.ackTemplate, fields)),
    disclosure,
    footer: fillTemplate(s.receiptFooter, fields).trim(),
    signerName: s.signerName,
    signerTitle: s.signerTitle,
    details,
    ledger: [],
    ledgerTotals: null,
  };
}

// ---------- year-end statement ----------

export type StatementGift = LetterGift & { campaignName?: string };

export function summarizeStatement(gifts: StatementGift[]) {
  let cash = 0;
  let goods = 0;
  let inKindCount = 0;
  for (const g of gifts) {
    if (isInKind(g)) {
      inKindCount += 1;
      continue;
    }
    cash += g.amount;
    goods += goodsValue(g);
  }
  return { cash, goods, net: Math.max(0, cash - goods), inKindCount, count: gifts.length };
}

export function buildStatement(input: {
  settings: ResolvedSettings;
  donor: LetterDonor;
  household: LetterHousehold;
  year: number;
  gifts: StatementGift[];
  today: string;
}): Letter {
  const { settings: s, donor, household } = input;
  const base = commonFields(s, donor, household);
  const gifts = [...input.gifts].sort((a, b) => a.giftDate.localeCompare(b.giftDate));
  const totals = summarizeStatement(gifts);
  const fields: Record<string, string> = {
    ...base,
    taxYear: String(input.year),
    yearTotal: formatMoney(totals.cash),
    giftCount: String(totals.count),
    amount: formatMoney(totals.cash),
    giftDescription: formatMoney(totals.cash),
    giftDate: "",
    campaign: "",
    designation: "",
  };

  const ledger: StatementLine[] = gifts.map((g) => ({
    date: formatLongDate(g.giftDate),
    description: isInKind(g)
      ? `In-kind: ${str(g.inKindDescription) || "donated item(s)"}`
      : [str(g.campaignName), str(g.designation)].filter(Boolean).join(" · ") || "Gift",
    method: giftTypeLabel(g.giftType) + (g.checkNumber ? ` #${g.checkNumber}` : ""),
    amount: isInKind(g) ? "Not stated" : formatMoney(g.amount),
    goods: !isInKind(g) && goodsValue(g) > 0 ? formatMoney(goodsValue(g)) : "None",
  }));

  const disclosureParts: string[] = [];
  if (totals.goods > 0) {
    disclosureParts.push(
      `Goods or services were provided in exchange for some of these gifts, as noted in the table above, with a total estimated fair market value of ${formatMoney(totals.goods)}. For those gifts, the deductible amount is limited to the amount by which the gift exceeds the value of what you received.`
    );
    disclosureParts.push("No goods or services were provided in exchange for any other gift listed.");
  } else {
    disclosureParts.push("No goods or services were provided in exchange for any of the gifts listed.");
  }
  if (totals.inKindCount > 0) {
    disclosureParts.push("In-kind gifts are listed by description. We do not place a value on donated items.");
  }

  return {
    kind: "statement",
    date: formatLongDate(input.today),
    org: orgBlock(s),
    recipientLines: recipientLines(donor, household),
    subject: fillTemplate(s.statementSubject, fields),
    body: paragraphs(fillTemplate(s.statementTemplate, fields)),
    disclosure: disclosureParts.join(" "),
    footer: fillTemplate(s.receiptFooter, fields).trim(),
    signerName: s.signerName,
    signerTitle: s.signerTitle,
    details: [],
    ledger,
    ledgerTotals: {
      gifts: formatMoney(totals.cash),
      goods: formatMoney(totals.goods),
      net: formatMoney(totals.net),
    },
  };
}

// ---------- email renderings ----------

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The body as the donor reads it. The closing paragraph is followed by the signer. */
export function letterToText(letter: Letter): string {
  const out: string[] = [];
  out.push(...letter.body);
  out.push([letter.signerName, letter.signerTitle, letter.org.name].filter(Boolean).join("\n"));
  if (letter.details.length) {
    out.push(letter.details.map((d) => `${d.label}: ${d.value}`).join("\n"));
  }
  if (letter.ledger.length) {
    out.push(
      letter.ledger
        .map((l) => `${l.date}  ${l.description}  ${l.method}  ${l.amount}${l.goods !== "None" ? `  (goods/services ${l.goods})` : ""}`)
        .join("\n")
    );
    if (letter.ledgerTotals) out.push(`Total gifts: ${letter.ledgerTotals.gifts}`);
  }
  out.push(letter.disclosure);
  if (letter.footer) out.push(letter.footer);
  const contact = [...letter.org.addressLines, letter.org.contactLine].filter(Boolean).join("\n");
  if (contact) out.push(contact);
  return out.join("\n\n");
}

export function letterToHtml(letter: Letter): string {
  const p = (t: string) => `<p style="margin:0 0 14px">${escapeHtml(t)}</p>`;
  const parts: string[] = [];
  parts.push(
    `<div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.55;color:#1f2933;max-width:600px">`
  );
  parts.push(
    `<div style="font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#52606d;border-bottom:1px solid #e4e7eb;padding-bottom:12px;margin-bottom:18px"><strong style="color:#1f2933;font-size:15px">${escapeHtml(letter.org.name)}</strong><br>${letter.org.addressLines.map(escapeHtml).join("<br>")}</div>`
  );
  for (const b of letter.body) parts.push(p(b));
  parts.push(
    `<p style="margin:0 0 18px">${[letter.signerName, letter.signerTitle].filter(Boolean).map(escapeHtml).join("<br>")}</p>`
  );
  const rows = letter.details.length
    ? letter.details.map((d) => [d.label, d.value])
    : [];
  if (rows.length) {
    parts.push(
      `<table style="border-collapse:collapse;font-family:Helvetica,Arial,sans-serif;font-size:13px;margin:0 0 16px">${rows
        .map(
          ([k, v]) =>
            `<tr><td style="padding:4px 16px 4px 0;color:#52606d">${escapeHtml(k)}</td><td style="padding:4px 0;color:#1f2933"><strong>${escapeHtml(v)}</strong></td></tr>`
        )
        .join("")}</table>`
    );
  }
  if (letter.ledger.length) {
    parts.push(
      `<table style="border-collapse:collapse;width:100%;font-family:Helvetica,Arial,sans-serif;font-size:13px;margin:0 0 16px"><tr>${["Date", "Gift", "Method", "Amount", "Goods/services"]
        .map((h) => `<th style="text-align:left;border-bottom:1px solid #cbd2d9;padding:6px 8px 6px 0">${h}</th>`)
        .join("")}</tr>${letter.ledger
        .map(
          (l) =>
            `<tr>${[l.date, l.description, l.method, l.amount, l.goods]
              .map((c) => `<td style="border-bottom:1px solid #e4e7eb;padding:6px 8px 6px 0">${escapeHtml(c)}</td>`)
              .join("")}</tr>`
        )
        .join("")}${
        letter.ledgerTotals
          ? `<tr><td colspan="3" style="padding:8px 8px 0 0"><strong>Total</strong></td><td style="padding:8px 8px 0 0"><strong>${escapeHtml(letter.ledgerTotals.gifts)}</strong></td><td style="padding:8px 0 0">${escapeHtml(letter.ledgerTotals.goods)}</td></tr>`
          : ""
      }</table>`
    );
  }
  parts.push(`<p style="margin:0 0 14px;font-size:13px;color:#3e4c59">${escapeHtml(letter.disclosure)}</p>`);
  if (letter.footer) {
    parts.push(`<p style="margin:0;font-size:12px;color:#7b8794">${escapeHtml(letter.footer)}</p>`);
  }
  parts.push(`</div>`);
  return parts.join("");
}
