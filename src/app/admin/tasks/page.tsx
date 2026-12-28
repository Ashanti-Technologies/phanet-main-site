import { getMyTasks } from "@/actions/pastoral";
import { can } from "@/lib/auth-guard";
import { FilterTabs } from "@/app/admin/_components/filter-tabs";
import { MyTasksList } from "./_components/my-tasks-list";

const FILTERS = ["open", "done", "all"] as const;
type Filter = (typeof FILTERS)[number];

export default async function AdminTasksPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const filter: Filter = FILTERS.find((f) => f === sp.status) ?? "open";
  const [tasks, canSeeMembers] = await Promise.all([getMyTasks(), can("read", "Member")]);

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const isOverdue = (t: (typeof tasks)[number]) => t.status === "OPEN" && !!t.dueAt && t.dueAt < today;

  const open = tasks.filter((t) => t.status === "OPEN");
  const closed = tasks.filter((t) => t.status !== "OPEN");
  const overdue = open.filter(isOverdue).length;
  const shown = filter === "open" ? open : filter === "done" ? closed : tasks;

  const summary = open.length
    ? `${open.length} open${overdue ? `, ${overdue} overdue` : ""}.`
    : "Nothing open. Follow-ups given to you show up here.";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">My tasks</h1>
        <p className="text-sm text-muted-foreground">{summary}</p>
      </div>

      <FilterTabs
        label="Task status"
        value={filter}
        tabs={[
          { value: "open", label: "Open", href: "/admin/tasks", count: open.length },
          { value: "done", label: "Closed", href: "/admin/tasks?status=done", count: closed.length },
          { value: "all", label: "All", href: "/admin/tasks?status=all" },
        ]}
      />

      <MyTasksList
        canSeeMembers={canSeeMembers}
        empty={
          filter === "open"
            ? "No open tasks. Take a guest from New guests, or wait for someone to give you a follow-up."
            : filter === "done"
              ? "Nothing closed yet. Tasks you mark done or cancel move here."
              : "No tasks have been given to you yet."
        }
        tasks={shown.map((task) => ({
          id: task.id,
          title: task.title,
          notes: task.notes,
          dueAt: task.dueAt?.toISOString() ?? null,
          overdue: isOverdue(task),
          status: task.status,
          member: task.member,
          from: task.createdBy.name,
          firstVisit: !!task.guest,
        }))}
      />
    </div>
  );
}
