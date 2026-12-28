// Self-check for the email typo suggestion. Run: pnpm tsx scripts/email-typo-check.ts
import assert from "node:assert/strict";
import { suggestEmail } from "../src/lib/email-typo";

for (const d of ["gamil.com", "gmial.com", "gmai.com", "gmail.con", "gmail.co", "email.com", "GMAIL.CM"]) {
  assert.equal(suggestEmail(`ama@${d}`), "ama@gmail.com", d);
}
assert.equal(suggestEmail(" ama@yaho.com "), "ama@yahoo.com");
assert.equal(suggestEmail("ama@iclod.com"), "ama@icloud.com");

// Real addresses are left alone.
for (const ok of ["ama@gmail.com", "ama@ymail.com", "ama@mail.com", "ama@yahoo.co.uk", "ama@live.com", "ama@ug.edu.gh", "ama@phanerosisnetwork.com"]) {
  assert.equal(suggestEmail(ok), null, ok);
}
// Not an email yet.
for (const junk of ["", "ama", "@gamil.com", "ama@"]) assert.equal(suggestEmail(junk), null, junk);

process.stdout.write("email-typo-check ok\n");
