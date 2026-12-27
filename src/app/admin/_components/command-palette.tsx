"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import { signOut } from "@/lib/auth-client";
import {
  CalendarDays,
  FileText,
  FolderKanban,
  HeartHandshake,
  Home,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Library,
  Images,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Users,
  ClipboardList,
  BarChart3,
  Globe,
  Wallet,
  Quote,
  UserPlus,
  UserCheck,
  Sparkles,
} from "lucide-react";

type Item = {
  label: string;
  /** Admin route; hidden unless the user may open it. */
  href?: string;
  icon: React.ReactNode;
  onSelect: () => void;
  shortcut?: string;
  keywords?: string[];
};

type Group = {
  heading: string;
  items: Item[];
};

export function CommandPalette({ allowed }: { allowed: string[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { setTheme } = useTheme();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function go(href: string) {
    return () => {
      setOpen(false);
      router.push(href);
    };
  }

  async function handleSignOut() {
    setOpen(false);
    await signOut();
    router.push("/admin/login");
    router.refresh();
  }

  const groups: Group[] = [
    {
      heading: "Navigation",
      items: [
        {
          label: "Dashboard",
          icon: <LayoutDashboard className="h-4 w-4" />,
          href: "/admin",
          onSelect: go("/admin"),
          keywords: ["home", "overview"],
        },
        {
          label: "Ask a data question",
          icon: <Sparkles className="h-4 w-4" />,
          href: "/admin/ask",
          onSelect: go("/admin/ask"),
          keywords: ["ask", "ai", "assistant", "question", "registrations", "stats"],
        },
        {
          label: "Events",
          icon: <CalendarDays className="h-4 w-4" />,
          href: "/admin/content/events",
          onSelect: go("/admin/content/events"),
        },
        {
          label: "Check-in",
          icon: <UserCheck className="h-4 w-4" />,
          href: "/admin/check-in",
          onSelect: go("/admin/check-in"),
          keywords: ["attendance", "arrival", "session", "door", "headcount"],
        },
        {
          label: "Pages",
          icon: <FileText className="h-4 w-4" />,
          href: "/admin/content/pages",
          onSelect: go("/admin/content/pages"),
        },
        {
          label: "Homepage",
          icon: <Home className="h-4 w-4" />,
          href: "/admin/content/homepage",
          onSelect: go("/admin/content/homepage"),
        },
        {
          label: "Testimonials",
          icon: <Quote className="h-4 w-4" />,
          href: "/admin/content/testimonials",
          onSelect: go("/admin/content/testimonials"),
        },
        {
          label: "Sermons",
          icon: <MessageSquare className="h-4 w-4" />,
          href: "/admin/content/sermons",
          onSelect: go("/admin/content/sermons"),
        },
        {
          label: "Library",
          icon: <Library className="h-4 w-4" />,
          href: "/admin/content/library",
          onSelect: go("/admin/content/library"),
        },
        {
          label: "Gallery",
          icon: <Images className="h-4 w-4" />,
          href: "/admin/content/gallery",
          onSelect: go("/admin/content/gallery"),
        },
        {
          label: "Projects",
          icon: <FolderKanban className="h-4 w-4" />,
          href: "/admin/projects",
          onSelect: go("/admin/projects"),
        },
        {
          label: "Finance",
          icon: <Wallet className="h-4 w-4" />,
          href: "/admin/finance",
          onSelect: go("/admin/finance"),
          keywords: ["money", "income", "expenses", "tithe", "offering"],
        },
        {
          label: "Record income",
          icon: <Plus className="h-4 w-4" />,
          href: "/admin/finance/income/new",
          onSelect: go("/admin/finance/income/new"),
          keywords: ["tithe", "offering", "collection", "gift"],
        },
        {
          label: "Record expense",
          icon: <Plus className="h-4 w-4" />,
          href: "/admin/finance/expenses/new",
          onSelect: go("/admin/finance/expenses/new"),
          keywords: ["spend", "payment", "receipt"],
        },
        {
          label: "My tasks",
          icon: <ClipboardList className="h-4 w-4" />,
          href: "/admin/tasks",
          onSelect: go("/admin/tasks"),
          keywords: ["follow up", "pastoral"],
        },
        {
          label: "New guests",
          icon: <UserPlus className="h-4 w-4" />,
          href: "/admin/guests",
          onSelect: go("/admin/guests"),
          keywords: ["visitors", "first time", "follow up"],
        },
        {
          label: "Prayer requests",
          icon: <HeartHandshake className="h-4 w-4" />,
          href: "/admin/prayer-requests",
          onSelect: go("/admin/prayer-requests"),
          keywords: ["prayers", "requests"],
        },
        {
          label: "Member growth",
          icon: <BarChart3 className="h-4 w-4" />,
          href: "/admin/analytics/growth",
          onSelect: go("/admin/analytics/growth"),
          keywords: ["reports", "analytics", "members"],
        },
        {
          label: "Demographics",
          icon: <BarChart3 className="h-4 w-4" />,
          href: "/admin/analytics/demographics",
          onSelect: go("/admin/analytics/demographics"),
          keywords: ["reports", "analytics", "age", "gender", "units"],
        },
        {
          label: "Engagement & attendance",
          icon: <BarChart3 className="h-4 w-4" />,
          href: "/admin/analytics/engagement",
          onSelect: go("/admin/analytics/engagement"),
          keywords: ["reports", "analytics", "attendance"],
        },
        {
          label: "Member map",
          icon: <Globe className="h-4 w-4" />,
          href: "/admin/analytics/geography",
          onSelect: go("/admin/analytics/geography"),
          keywords: ["reports", "analytics", "map", "countries", "regions", "location"],
        },
        {
          label: "Users",
          icon: <Users className="h-4 w-4" />,
          href: "/admin/users",
          onSelect: go("/admin/users"),
          keywords: ["members", "people"],
        },
        {
          label: "Settings",
          icon: <Settings className="h-4 w-4" />,
          href: "/admin/settings",
          onSelect: go("/admin/settings"),
          keywords: ["preferences", "ask bar", "whatsapp", "two-factor", "2fa"],
        },
        {
          label: "Church units",
          icon: <Settings className="h-4 w-4" />,
          href: "/admin/settings/church-units",
          onSelect: go("/admin/settings/church-units"),
          keywords: ["settings"],
        },
        {
          label: "Audit log",
          icon: <Settings className="h-4 w-4" />,
          href: "/admin/settings/audit",
          onSelect: go("/admin/settings/audit"),
          keywords: ["history", "activity", "changes", "who"],
        },
      ],
    },
    {
      heading: "Quick actions",
      items: [
        {
          label: "New project",
          icon: <Plus className="h-4 w-4" />,
          href: "/admin/projects/new",
          onSelect: go("/admin/projects/new"),
          keywords: ["create", "add"],
        },
        {
          label: "New event",
          icon: <Plus className="h-4 w-4" />,
          href: "/admin/content/events/new",
          onSelect: go("/admin/content/events/new"),
          keywords: ["create", "add"],
        },
        {
          label: "New page",
          icon: <Plus className="h-4 w-4" />,
          href: "/admin/content/pages/new",
          onSelect: go("/admin/content/pages/new"),
          keywords: ["create", "add"],
        },
      ],
    },
    {
      heading: "Preferences",
      items: [
        {
          label: "Light mode",
          icon: <Sun className="h-4 w-4" />,
          onSelect: () => {
            setTheme("light");
            setOpen(false);
          },
          keywords: ["theme"],
        },
        {
          label: "Dark mode",
          icon: <Moon className="h-4 w-4" />,
          onSelect: () => {
            setTheme("dark");
            setOpen(false);
          },
          keywords: ["theme"],
        },
        {
          label: "System theme",
          icon: <Monitor className="h-4 w-4" />,
          onSelect: () => {
            setTheme("system");
            setOpen(false);
          },
          keywords: ["theme", "auto"],
        },
      ],
    },
    {
      heading: "Account",
      items: [
        {
          label: "Sign out",
          icon: <LogOut className="h-4 w-4" />,
          onSelect: handleSignOut,
        },
      ],
    },
  ];
  const visibleGroups = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.href || allowed.includes(i.href)) }))
    .filter((g) => g.items.length > 0);

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Command menu"
      shouldFilter
      className="fixed inset-0 z-50 grid place-items-start sm:place-items-center pt-24 sm:pt-0"
      overlayClassName="fixed inset-0 z-40 bg-background/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
      contentClassName="relative z-50 w-full max-w-lg mx-4 rounded-xl border bg-popover text-popover-foreground shadow-2xl overflow-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2.5">
        <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
        <Command.Input
          placeholder="Type a command or search…"
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden sm:inline-flex h-5 select-none items-center rounded border bg-muted px-1.5 font-mono text-xs font-medium text-muted-foreground">
          ESC
        </kbd>
      </div>
      <Command.List className="max-h-80 overflow-y-auto p-1.5">
        <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
          No matches found.
        </Command.Empty>
        {visibleGroups.map((group) => (
          <Command.Group
            key={group.heading}
            heading={group.heading}
            className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground/70"
          >
            {group.items.map((item) => (
              <Command.Item
                key={item.label}
                value={[item.label, ...(item.keywords ?? [])].join(" ")}
                onSelect={item.onSelect}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
              >
                <span className="text-muted-foreground">{item.icon}</span>
                <span className="flex-1 truncate">{item.label}</span>
                {item.shortcut && (
                  <kbd className="text-xs font-mono text-muted-foreground">
                    {item.shortcut}
                  </kbd>
                )}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <kbd className="rounded border bg-muted px-1 py-0.5 font-mono">↑↓</kbd>
          navigate
        </span>
        <span className="flex items-center gap-1.5">
          <kbd className="rounded border bg-muted px-1 py-0.5 font-mono">↵</kbd>
          select
        </span>
        <span className="hidden sm:flex items-center gap-1.5">
          <kbd className="rounded border bg-muted px-1 py-0.5 font-mono">⌘K</kbd>
          toggle
        </span>
      </div>
    </Command.Dialog>
  );
}

export function CommandTrigger() {
  function open() {
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "k",
        metaKey: true,
        bubbles: true,
      }),
    );
  }

  return (
    <button
      type="button"
      onClick={open}
      aria-label="Open command menu"
      className="group hidden sm:flex h-9 items-center gap-2 rounded-md border bg-background px-2.5 text-sm text-muted-foreground hover:text-foreground hover:bg-accent transition-colors min-w-[200px]"
    >
      <Search className="h-3.5 w-3.5" aria-hidden />
      <span className="flex-1 text-left">Search…</span>
      <kbd className="inline-flex h-5 select-none items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-xs font-medium text-muted-foreground">
        <span>⌘</span>
        <span>K</span>
      </kbd>
    </button>
  );
}
