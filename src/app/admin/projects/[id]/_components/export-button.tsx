"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import { getCommitmentsForExport } from "@/actions/commitments";
import { Button } from "@/app/components/ui/button";

export function ExportButton({ projectId, projectTitle }: { projectId: string; projectTitle: string }) {
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleExport() {
    setIsExporting(true);
    setError(null);
    try {
      const data = await getCommitmentsForExport(projectId);
      if (data.length === 0) {
        setError("There are no pledges to export yet.");
        return;
      }
      const ws = XLSX.utils.json_to_sheet(data);
      ws["!cols"] = Object.keys(data[0]).map((key) => ({
        wch: Math.max(key.length, ...data.map((row) => String(row[key as keyof typeof row] ?? "").length)),
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Pledges");
      XLSX.writeFile(wb, `${projectTitle.replace(/[^a-zA-Z0-9]/g, "_")}_pledges_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (err) {
      console.error("Pledge export failed:", err);
      setError("The export didn't finish. Try again.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button variant="outline" size="sm" onClick={handleExport} disabled={isExporting}>
        {isExporting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
        Export to Excel
      </Button>
    </div>
  );
}
