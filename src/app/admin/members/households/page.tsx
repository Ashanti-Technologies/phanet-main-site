import { listHouseholds } from "@/actions/households";
import { can, scopeOf } from "@/lib/auth-guard";
import { HouseholdsTable } from "./_components/households-table";

export default async function HouseholdsPage() {
  const [households, canCreate, canEdit, canDelete, memberUpdate, memberExport] =
    await Promise.all([
      listHouseholds(),
      can("create", "Household"),
      can("update", "Household"),
      can("delete", "Household"),
      scopeOf("update", "Member"),
      scopeOf("export", "Member"),
    ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Households</h1>
        <p className="text-sm text-muted-foreground">
          Group related members for pastoral care and communications.
        </p>
      </div>

      <HouseholdsTable
        rows={households}
        canCreate={canCreate}
        canEdit={canEdit}
        canDelete={canDelete}
        // Assigning and exporting need org-wide access (see the actions).
        canAssign={memberUpdate === "all"}
        canExport={memberExport === "all"}
      />
    </div>
  );
}
