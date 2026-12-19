import {
  BarChart3,
  Banknote,
  Bell,
  BookOpen,
  CircleDollarSign,
  CreditCard,
  FileText,
  Flag,
  Layers,
  LayoutDashboard,
  Library,
  ListOrdered,
  Megaphone,
  MessageSquare,
  Newspaper,
  PenLine,
  Receipt,
  Rss,
  Scale,
  Settings,
  ShieldAlert,
  Store,
  TrendingUp,
  User,
  UserCheck,
  Users,
  Wallet,
  Webhook,
  Bot,
  type LucideIcon,
} from "lucide-react";
import type { PermissionKey } from "@/config/permissions";

/**
 * Navigation config. Hrefs are locale-independent — always render them
 * through <Link> from "@/i18n/navigation" which adds the locale prefix.
 */

export interface NavItem {
  labelKey: string;
  href: string;
  icon?: LucideIcon;
  exact?: boolean;
  permission?: PermissionKey;
}

export interface NavGroup {
  titleKey: string;
  items: NavItem[];
}

export const publicNav: NavItem[] = [
  { labelKey: "nav.explore", href: "/explore" },
  { labelKey: "nav.articles", href: "/articles" },
  { labelKey: "nav.books", href: "/books" },
  { labelKey: "nav.authors", href: "/authors" },
  { labelKey: "nav.categories", href: "/categories" },
  { labelKey: "nav.pricing", href: "/pricing" },
];

export const dashboardNav: NavGroup[] = [
  {
    titleKey: "navGroups.overview",
    items: [
      { labelKey: "nav.dashboard", href: "/dashboard", icon: LayoutDashboard, exact: true },
      { labelKey: "nav.collaboration", href: "/collaboration", icon: Users },
      { labelKey: "nav.applications", href: "/collaboration/applications", icon: Megaphone },
    ],
  },
  {
    titleKey: "navGroups.content",
    items: [
      { labelKey: "nav.myArticles", href: "/dashboard/articles", icon: FileText },
      { labelKey: "nav.myBooks", href: "/dashboard/books", icon: BookOpen },
      { labelKey: "nav.chapters", href: "/chapters", icon: ListOrdered },
      { labelKey: "nav.editor", href: "/editor", icon: PenLine },
      { labelKey: "nav.library", href: "/library", icon: Library },
    ],
  },
  {
    titleKey: "navGroups.social",
    items: [
      { labelKey: "nav.feed", href: "/dashboard/feed", icon: Rss },
      { labelKey: "nav.messages", href: "/messages", icon: MessageSquare },
      { labelKey: "nav.notifications", href: "/notifications", icon: Bell },
    ],
  },
  {
    titleKey: "navGroups.monetization",
    items: [
      {
        labelKey: "nav.marketplace",
        href: "/dashboard/marketplace",
        icon: Store,
        permission: "marketplace:sell",
      },
      { labelKey: "nav.earnings", href: "/earnings", icon: TrendingUp },
      { labelKey: "nav.wallet", href: "/wallet", icon: Wallet, permission: "wallet:view" },
      { labelKey: "nav.subscriptions", href: "/subscriptions", icon: CreditCard },
    ],
  },
  {
    titleKey: "navGroups.insights",
    items: [{ labelKey: "nav.analytics", href: "/analytics", icon: BarChart3 }],
  },
];

export const adminNav: NavGroup[] = [
  {
    titleKey: "adminNav.overview",
    items: [
      { labelKey: "nav.dashboard", href: "/admin/dashboard", icon: LayoutDashboard, exact: true },
    ],
  },
  {
    titleKey: "adminNav.manage",
    items: [
      { labelKey: "adminNav.users", href: "/admin/users", icon: Users, permission: "admin:users" },
      {
        labelKey: "adminNav.authors",
        href: "/admin/authors",
        icon: UserCheck,
        permission: "admin:users",
      },
      {
        labelKey: "adminNav.publications",
        href: "/admin/publications",
        icon: Newspaper,
        permission: "admin:content",
      },
      {
        labelKey: "adminNav.collaboration",
        href: "/admin/collaboration",
        icon: Users,
        permission: "admin:content",
      },
      {
        labelKey: "adminNav.marketplace",
        href: "/admin/marketplace",
        icon: Store,
        permission: "admin:marketplace",
      },
    ],
  },
  {
    titleKey: "adminNav.moderation",
    items: [
      {
        labelKey: "adminNav.moderation",
        href: "/admin/moderation",
        icon: ShieldAlert,
        permission: "admin:moderation",
      },
      {
        labelKey: "adminNav.reports",
        href: "/admin/reports",
        icon: Flag,
        permission: "admin:reports",
      },
      { labelKey: "adminNav.dmca", href: "/admin/dmca", icon: Scale, permission: "admin:dmca" },
    ],
  },
  {
    titleKey: "adminNav.finance",
    items: [
      {
        labelKey: "adminNav.transactions",
        href: "/admin/transactions",
        icon: Receipt,
        permission: "admin:finance",
      },
      {
        labelKey: "adminNav.payouts",
        href: "/admin/payouts",
        icon: Banknote,
        permission: "admin:finance",
      },
      {
        labelKey: "adminNav.subscriptions",
        href: "/admin/subscriptions",
        icon: CreditCard,
        permission: "admin:finance",
      },
      {
        labelKey: "adminNav.plans",
        href: "/admin/plans",
        icon: Layers,
        permission: "admin:finance",
      },
      {
        labelKey: "adminNav.currencies",
        href: "/admin/currencies",
        icon: CircleDollarSign,
        permission: "admin:finance",
      },
      {
        labelKey: "adminNav.gateways",
        href: "/admin/gateways",
        icon: CreditCard,
        permission: "admin:finance",
      },
      {
        labelKey: "adminNav.webhooks",
        href: "/admin/webhooks",
        icon: Webhook,
        permission: "admin:finance",
      },
    ],
  },
  {
    titleKey: "adminNav.system",
    items: [
      {
        labelKey: "adminNav.notifications",
        href: "/admin/notifications",
        icon: Megaphone,
        permission: "admin:settings",
      },
      {
        labelKey: "adminNav.settings",
        href: "/admin/settings",
        icon: Settings,
        permission: "admin:settings",
      },
      {
        labelKey: "adminNav.bot",
        href: "/admin/settings/bot",
        icon: Bot,
        permission: "admin:settings",
      },
    ],
  },
];

export const userMenuNav: NavItem[] = [
  { labelKey: "nav.profile", href: "/profile", icon: User },
  { labelKey: "nav.settings", href: "/settings", icon: Settings },
];

export const footerNav: NavItem[] = [
  { labelKey: "nav.about", href: "/about" },
  { labelKey: "nav.contact", href: "/contact" },
  { labelKey: "nav.pricing", href: "/pricing" },
  { labelKey: "footer.privacy", href: "/privacy" },
  { labelKey: "footer.terms", href: "/terms" },
  { labelKey: "footer.dmca", href: "/dmca" },
];
