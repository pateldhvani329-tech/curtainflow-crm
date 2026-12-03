import { useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Boxes,
  CalendarCheck,
  CalendarDays,
  History,
  PackageOpen,
  ClipboardList,
  Factory,
  FileText,
  Hammer,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Package,
  Receipt,
  Ruler,
  Settings,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { initials } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { GlobalSearch } from "@/components/crm/global-search";
import { CurrencySwitcher } from "@/components/crm/currency-switcher";
import { BrandLogo } from "@/components/crm/brand-logo";

type NavItem = { to: string; label: string; icon: typeof Users };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Overview", items: [{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard }, { to: "/schedule", label: "Schedule", icon: CalendarDays }, { to: "/tasks", label: "Tasks", icon: CalendarCheck }] },
  {
    group: "Sales",
    items: [
      { to: "/customers", label: "Customers", icon: Users },
      { to: "/enquiries", label: "Enquiries", icon: MessageSquareText },
      { to: "/measurements", label: "Measurements", icon: Ruler },
      { to: "/quotations", label: "Quotations", icon: FileText },
    ],
  },
  {
    group: "Operations",
    items: [
      { to: "/orders", label: "Orders", icon: ShoppingCart },
      { to: "/production", label: "Production", icon: Factory },
      { to: "/installations", label: "Installations", icon: Hammer },
    ],
  },
  {
    group: "Catalogue",
    items: [
      { to: "/products", label: "Fabrics & Products", icon: Package },
      { to: "/inventory", label: "Inventory", icon: Boxes },
      { to: "/suppliers", label: "Suppliers", icon: Truck },
      { to: "/purchase-orders", label: "Supplier Orders", icon: PackageOpen },
    ],
  },
  { group: "Finance", items: [{ to: "/invoices", label: "Invoices & Payments", icon: Receipt }] },
  {
    group: "Admin",
    items: [
      { to: "/staff", label: "Staff", icon: UserCog },
      { to: "/reports", label: "Reports", icon: BarChart3 },
      { to: "/activity", label: "Activity Log", icon: History },
      { to: "/notifications", label: "Notifications", icon: Bell },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

function useUnreadCount() {
  return useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: async () => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false);
      return count ?? 0;
    },
    refetchInterval: 60_000,
  });
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const unread = useUnreadCount();
  return (
    <div className="crm-sidebar-scroll flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain bg-[#e9eff5] text-foreground">
      <div className="sticky top-0 z-10 shrink-0 bg-[#e9eff5] px-5 py-5">
        <BrandLogo className="h-11 w-40 object-contain object-left" />
        <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          CRM Suite
        </p>
      </div>

      <nav className="flex-1 space-y-5 px-3 pb-6">
        {NAV.map((g) => (
          <div key={g.group}>
            <p className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/70">
              {g.group}
            </p>
            <ul className="space-y-0.5">
              {g.items.map((item) => {
                const active = pathname === item.to || pathname.startsWith(item.to + "/");
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={onNavigate}
                      className={cn(
                        "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-white text-foreground shadow-sm"
                          : "text-foreground/75 hover:bg-white/70 hover:text-foreground",
                      )}
                    >
                      <item.icon className={cn("size-4", active ? "text-primary" : "opacity-80")} />
                      <span className="flex-1">{item.label}</span>
                      {item.to === "/notifications" && (unread.data ?? 0) > 0 && (
                        <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                          {unread.data}
                        </span>
                      )}
                      {active && <span className="h-5 w-1 rounded-full bg-primary" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="sticky bottom-0 z-10 mt-auto shrink-0 border-t border-border bg-[#e9eff5] px-5 py-4 text-[11px] text-muted-foreground">
        <ClipboardList className="mr-1 inline size-3" /> Curtain & blind management
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { profile, roles, signOut } = useAuth();
  const navigate = useNavigate();
  const unread = useUnreadCount();

  return (
    <div className="min-h-screen min-w-0 overflow-x-clip bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border lg:block">
        <SidebarNav />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-64 border-0 p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 min-w-0 items-center gap-2 border-b bg-card/85 px-3 backdrop-blur sm:gap-3 sm:px-4 md:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu />
          </Button>
          <div className="flex min-w-0 flex-1 justify-start">
            <GlobalSearch pages={NAV.flatMap((g) => g.items)} />
          </div>
          <CurrencySwitcher />
          <Button variant="ghost" size="icon" className="relative" asChild>
            <Link to="/notifications" aria-label="Notifications">
              <Bell />
              {(unread.data ?? 0) > 0 && (
                <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-destructive ring-2 ring-card" />
              )}
            </Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 transition-colors hover:bg-muted">
                <span className="flex size-8 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-primary-foreground">
                  {initials(profile?.full_name)}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-sm font-semibold leading-tight">{profile?.full_name || "Staff"}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {roles.map((r) => ROLE_LABELS[r]).join(", ")}
                  </span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="truncate">{profile?.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/settings">
                  <Settings /> Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={async () => {
                  await signOut();
                  void navigate({ to: "/auth" });
                }}
              >
                <LogOut /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main className="mx-auto w-full max-w-[1400px] min-w-0 px-3 py-4 sm:px-4 sm:py-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
