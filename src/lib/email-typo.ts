// Catches misspelt email providers ("gamil.com") before we send a link nowhere.
// Self-check: pnpm tsx scripts/email-typo-check.ts

const COMMON = ["gmail.com", "yahoo.com", "icloud.com", "outlook.com", "hotmail.com"];
// Real providers that sit within two edits of a common one.
const REAL = new Set([...COMMON, "ymail.com", "mail.com"]);

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** The same address at the provider they most likely meant, or null. Only ever a suggestion. */
export function suggestEmail(email: string): string | null {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  const domain = trimmed.slice(at + 1).toLowerCase();
  if (at < 1 || !domain || REAL.has(domain)) return null;
  const fix = COMMON.find((d) => distance(domain, d) <= 2);
  return fix ? trimmed.slice(0, at + 1) + fix : null;
}
