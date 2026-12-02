import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/**
 * Locale-aware navigation APIs.
 * ALWAYS use these instead of next/link and next/navigation in pages/components:
 *   import { Link, useRouter, usePathname, redirect } from "@/i18n/navigation";
 */
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);