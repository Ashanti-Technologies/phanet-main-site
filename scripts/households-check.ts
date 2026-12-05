// Self-check for household rows and the export filter. Run: pnpm tsx scripts/households-check.ts
import assert from "node:assert/strict";
import { householdRow, matchesHouseholdQuery, sizeLabel, type HouseholdMember } from "../src/lib/households";
import { parseTableQuery } from "../src/app/components/data-table/search-params";

assert.equal(sizeLabel(0), "Empty");
assert.equal(sizeLabel(1), "1 member");
assert.equal(sizeLabel(3), "2–4 members");
assert.equal(sizeLabel(5), "5+ members");

const member = (over: Partial<HouseholdMember>): HouseholdMember => ({
  id: Math.random().toString(36),
  fullName: "Kofi Mensah",
  preferredName: null,
  photoUrl: null,
  status: "MEMBER",
  dob: null,
  email: null,
  phone: null,
  whatsapp: null,
  contactHidden: false,
  units: [],
  ...over,
});

const row = householdRow({
  id: "h1",
  name: "Mensah family",
  addressLine: "12 Palm St",
  city: "Kumasi",
  region: "Ashanti",
  notes: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  members: [
    member({ units: ["Choir"] }),
    member({ fullName: "Ama Mensah", status: "VISITOR", units: ["Choir", "Ushers"] }),
  ],
});

assert.deepEqual(row.statuses, ["Member", "Visitor"]);
assert.deepEqual(row.units, ["Choir", "Ushers"]);

const match = (qs: string) => matchesHouseholdQuery(row, parseTableQuery(new URLSearchParams(qs), ["size", "city", "region", "statuses", "units"]));
assert.ok(match(""));
assert.ok(match("q=ama"), "member names are searchable");
assert.ok(match("q=palm"), "address is searchable");
assert.ok(!match("q=accra"));
assert.ok(match("size=2–4 members"));
assert.ok(!match("size=Empty"));
assert.ok(match("statuses=Visitor,Inactive"), "any-of on arrays");
assert.ok(!match("statuses=Inactive"));
assert.ok(match("units=Ushers&city=Kumasi"));
assert.ok(!match("units=Ushers&city=Accra"), "filters combine with AND");

console.log("households-check: ok");
