"use client";

import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";

const ALL = "all";

/** Chapter filter for the guests queue: each option carries the URL it opens. */
export function ChapterFilter({
  value,
  options,
}: {
  value: string;
  options: { id: string; name: string; href: string }[];
}) {
  const router = useRouter();
  return (
    <Select
      value={value || ALL}
      onValueChange={(v) => router.push(options.find((o) => (o.id || ALL) === v)?.href ?? "/admin/guests")}
    >
      <SelectTrigger size="sm" className="w-56" aria-label="Chapter">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.id || ALL} value={o.id || ALL}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
