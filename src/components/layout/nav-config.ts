import {
  Banknote,
  MessageSquareText,
  House,
  HandCoins,
  Building2,
  Users,
  LayoutGrid,
  ArrowUpDown,
  CalendarCheck,
  CalendarRange,
  ClipboardCheck,
  ShieldCheck,
  Siren,
  Wrench,
  Package,
  FileText,
  Receipt,
  FileChartColumn,
  QrCode,
  UserCog,
  ScrollText,
  FileSignature,
  Wallet,
  BookUser,
  Landmark,
  Truck,
  MapPin,
  Hammer,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export type Role =
  "owner" | "admin" | "operations" | "technician" | "accountant";

export const ROLES: Role[] = [
  "owner",
  "admin",
  "operations",
  "technician",
  "accountant",
];

export interface NavItem {
  to: string;
  /** Translation key, never a literal — see the language rule in the README. */
  labelKey: string;
  icon: LucideIcon;
  roles: Role[];
  /** Marks a value the system scoped for the user rather than one they chose. */
  badgeKey?: string;
  badgeRoles?: Role[];
  /** Per-role label override, e.g. the technician's scoped customer list. */
  labelOverride?: Partial<Record<Role, string>>;
}

export interface NavGroup {
  labelKey: string;
  items: NavItem[];
}

/**
 * The sidebar narrows by dropping whole groups, not by disabling items.
 *
 * A greyed-out entry would remind the user every day of something they can
 * never reach; an absent one simply is not part of their product. A group whose
 * items are all hidden disappears with its heading — no empty headings.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: "nav.groups.records",
    items: [
      {
        // The office's first screen: what needs it today.
        to: "/home",
        labelKey: "home.title",
        icon: House,
        roles: ["owner", "admin", "operations"],
      },
      {
        // F12: questions about the firm's records. Everyone may ask; the
        // server answers only from what their own role may read.
        to: "/assistant",
        labelKey: "assistant.title",
        icon: Sparkles,
        roles: ["owner", "admin", "operations", "technician", "accountant"],
      },
      {
        to: "/customers",
        labelKey: "customer.title",
        icon: Users,
        roles: ["owner", "admin", "operations", "technician", "accountant"],
        // The technician sees only assigned customers, so the label says so and
        // the dashed chip marks it as system-scoped. An empty list is then a
        // stated condition rather than a failure.
        labelOverride: { technician: "nav.myCustomers" },
        badgeKey: "nav.assigned",
        badgeRoles: ["technician"],
      },
      {
        to: "/complexes",
        labelKey: "complex.title",
        icon: LayoutGrid,
        roles: ["owner", "admin", "operations"],
      },
      {
        to: "/buildings",
        labelKey: "building.title",
        icon: Building2,
        roles: ["owner", "admin", "operations", "technician"],
      },
      {
        to: "/elevators",
        labelKey: "elevator.title",
        icon: ArrowUpDown,
        roles: ["owner", "admin", "operations", "technician"],
      },
      {
        // A technician's first entry, because it is their landing screen and
        // the list they come back to between lifts.
        to: "/today",
        labelKey: "plan.today",
        icon: CalendarCheck,
        roles: ["technician"],
      },
      {
        // A technician's faults, beside their day: the interruption to it.
        to: "/my-faults",
        labelKey: "fault.mine",
        icon: Wrench,
        roles: ["technician"],
      },
      {
        to: "/my-collections",
        labelKey: "fieldCollection.mine",
        icon: HandCoins,
        roles: ["technician", "operations"],
      },
      {
        // The board. The technician sees it too — narrowed by the server to
        // their customers — to find the fault the office phoned about.
        to: "/faults",
        labelKey: "fault.title",
        icon: Siren,
        roles: ["owner", "admin", "operations", "technician"],
      },
      {
        // What the inspectorate expects next, and what gets a lift sealed.
        to: "/inspections",
        labelKey: "inspection.title",
        icon: ShieldCheck,
        roles: ["owner", "admin", "operations"],
      },
      {
        // The office's month. Beside the visits it plans for.
        to: "/plan",
        labelKey: "plan.title",
        icon: CalendarRange,
        roles: ["owner", "admin", "operations"],
      },
      {
        // Under the elevators because that is what a visit is a record of.
        // The accountant is absent for the reason the server gives: a visit
        // is operational evidence, not anything an invoice is built from.
        to: "/maintenance-visits",
        labelKey: "visit.title",
        icon: ClipboardCheck,
        roles: ["owner", "admin", "operations", "technician"],
      },
      {
        // F10: where the phone was when the work was recorded. The office's
        // check; a technician only checks in.
        to: "/check-ins",
        labelKey: "checkIns.title",
        icon: MapPin,
        roles: ["owner", "admin", "operations"],
      },
      {
        // F11: new lifts and modernisations, quote to handover. The
        // accountant reads them for the instalments they post.
        to: "/projects",
        labelKey: "projects.title",
        icon: Hammer,
        roles: ["owner", "admin", "operations", "accountant"],
      },
    ],
  },
  {
    labelKey: "nav.groups.commercial",
    items: [
      {
        to: "/contracts",
        labelKey: "contract.title",
        icon: FileText,
        roles: ["owner", "admin", "operations", "accountant"],
      },
      {
        // Beside the contracts the drafts are made from. Operations runs the
        // fleet, not the money, and the server keeps it out; so does this.
        to: "/billing",
        labelKey: "billing.title",
        icon: Receipt,
        roles: ["owner", "admin", "accountant"],
      },
      {
        // What the firm offered to fix and the customer's answer.
        to: "/repair-quotes",
        labelKey: "quote.title",
        icon: FileSignature,
        roles: ["owner", "admin", "operations", "accountant"],
      },
      {
        // What each customer was told about their month. The accountant reads
        // them — they are what the customer was sent — and the technician has
        // the lifts, not the customer's paperwork.
        to: "/reports",
        labelKey: "report.title",
        icon: FileChartColumn,
        roles: ["owner", "admin", "operations", "accountant"],
      },
      {
        // F7: the firm's SMS. The owner and admin send; operations reads the log.
        to: "/messages",
        labelKey: "messaging.title",
        icon: MessageSquareText,
        roles: ["owner", "admin", "operations"],
      },
    ],
  },
  {
    // F0, the ledger. Reading money is the owner's, the admin's and the
    // accountant's; operations records collections from the customer page.
    labelKey: "nav.groups.finance",
    items: [
      {
        to: "/finance",
        labelKey: "finance.title",
        icon: Wallet,
        roles: ["owner", "admin", "accountant"],
      },
      {
        to: "/finance/accounts",
        labelKey: "ledger.accounts.title",
        icon: BookUser,
        roles: ["owner", "admin", "accountant"],
      },
      {
        to: "/finance/cash",
        labelKey: "ledger.cash.title",
        icon: Landmark,
        roles: ["owner", "admin", "accountant"],
      },
      {
        to: "/finance/suppliers",
        labelKey: "ledger.suppliers.title",
        icon: Truck,
        roles: ["owner", "admin", "accountant"],
      },
      {
        // F6: cheques and notes, by due date. The books' people only.
        to: "/finance/notes",
        labelKey: "notes.title",
        icon: Banknote,
        roles: ["owner", "admin", "accountant"],
      },
      {
        // F8: the money reports, and the maintenance matrix for operations.
        to: "/finance/reports",
        labelKey: "financeReports.title",
        icon: FileChartColumn,
        roles: ["owner", "admin", "operations", "accountant"],
      },
      {
        // F4: everyone reads stock; a technician sees what is in their van.
        to: "/stock",
        labelKey: "stock.title",
        icon: Package,
        roles: ["owner", "admin", "operations", "technician", "accountant"],
      },
    ],
  },
  {
    labelKey: "nav.groups.tools",
    items: [
      {
        to: "/qr-labels",
        labelKey: "qr.title",
        icon: QrCode,
        roles: ["owner", "admin", "operations", "technician"],
      },
    ],
  },
  {
    labelKey: "nav.groups.administration",
    items: [
      {
        to: "/users",
        labelKey: "user.title",
        icon: UserCog,
        roles: ["owner", "admin"],
      },
      {
        to: "/audit-logs",
        labelKey: "nav.auditLogs",
        icon: ScrollText,
        roles: ["owner", "admin"],
      },
    ],
  },
];

export function visibleGroups(role: Role): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.includes(role)),
  })).filter((group) => group.items.length > 0);
}

export function itemLabelKey(item: NavItem, role: Role): string {
  return item.labelOverride?.[role] ?? item.labelKey;
}

export function itemBadgeKey(item: NavItem, role: Role): string | undefined {
  return item.badgeRoles?.includes(role) ? item.badgeKey : undefined;
}

/**
 * The one item a path belongs to: the longest `to` the path sits under, on a
 * segment boundary. "/finance/accounts/1" is "Cariler", not also "Finans",
 * and "/plans" would not count as "/plan".
 */
export function activeNavTo(
  pathname: string,
  items: readonly { to: string }[],
): string | null {
  let best: string | null = null;
  for (const { to } of items) {
    const under =
      pathname === to || pathname.startsWith(to.endsWith("/") ? to : `${to}/`);
    if (under && (best === null || to.length > best.length)) best = to;
  }
  return best;
}
