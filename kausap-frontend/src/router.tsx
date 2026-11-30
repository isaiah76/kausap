import { useEffect } from "react";
import {
  Navigate,
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  useRouterState,
} from "@tanstack/react-router";
import { LandingPage } from "./pages/LandingPage";
import { PageFade } from "./components/PageFade";
import { Skeleton, SkeletonGroup } from "./components/dashboard/ui";

// Search values stay plain strings. TanStack's default parser would turn a token
// like "12e3" into a number and break email-verification and reset links.
const searchString = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export interface AuthSearch {
  mode?: "login" | "signup";
  invite?: string;
  email?: string;
}
export interface TokenSearch {
  token?: string;
  invite?: string;
}
export interface DashboardSearch {
  settings?: string;
  billing?: "success" | "cancelled";
}

const billingValue = (v: unknown): "success" | "cancelled" | undefined => (v === "success" || v === "cancelled" ? v : undefined);
const validateDashboard = (s: Record<string, unknown>): DashboardSearch => ({
  settings: searchString(s.settings),
  billing: billingValue(s.billing),
});
const validateToken = (s: Record<string, unknown>): TokenSearch => ({
  token: searchString(s.token),
  invite: searchString(s.invite),
});

const PAGE_TITLES: Record<string, string> = {
  "/": "Homepage",
  "/pricing": "Pricing",
  "/privacy": "Privacy Policy",
  "/terms": "Terms of Service",
  "/refund": "Refund Policy",
  "/cookies": "Cookie Policy",
  "/dashboard": "Overview",
  "/dashboard/inbox": "Chats",
  "/dashboard/agent": "AI Agent",
  "/dashboard/playground": "Playground",
  "/dashboard/guide": "Launch Guide",
};

function pageTitle(pathname: string, search: Record<string, unknown>) {
  if (pathname === "/auth") return search.mode === "signup" ? "Signup" : "Login";
  if (pathname.startsWith("/invite")) return "Accept Invite";
  return PAGE_TITLES[pathname] ?? "Homepage";
}

function RootLayout() {
  const { pathname, search } = useRouterState({ select: (s) => s.location });
  useEffect(() => {
    document.title = `Kausap - ${pageTitle(pathname, search as Record<string, unknown>)}`;
  }, [pathname, search]);

  // Fade in on every page switch. The dashboard is left alone: its tabs fade on their own
  // (see DashboardPage), so the sidebar stays still while only the content changes.
  if (pathname.startsWith("/dashboard")) return <Outlet />;
  return (
    <PageFade key={pathname.split("/")[1] || "home"}>
      <Outlet />
    </PageFade>
  );
}

function RoutePending() {
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: "4rem 1rem", width: "100%" }}>
      <div
        style={{
          width: 28,
          height: 28,
          border: "2px solid rgba(255, 255, 255, 0.15)",
          borderTopColor: "var(--brand, #c084fc)",
          borderRadius: "50%",
          animation: "dash-spin 0.7s linear infinite",
        }}
        role="status"
        aria-label="Loading"
      />
    </div>
  );
}

/** Shown while a dashboard tab's code or data is slow to arrive. */
function TabPending() {
  return (
    <SkeletonGroup label="Loading" className="dash-skeleton-stack dash-skeleton-pad">
      <Skeleton height={28} width="30%" />
      <Skeleton height={120} />
      <Skeleton height={220} />
    </SkeletonGroup>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => <Navigate to="/" replace />,
});

// Stripe's success/cancel URLs point at the marketing root. Land the user in the
// dashboard with the Settings popup open and pass the result on.
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (s: Record<string, unknown>): { billing?: "success" | "cancelled" } => ({ billing: billingValue(s.billing) }),
  beforeLoad: ({ search }) => {
    if (search.billing) throw redirect({ to: "/dashboard", search: { settings: "1", billing: search.billing }, replace: true });
  },
  component: LandingPage,
});

const lazyPage = (load: () => Promise<any>, name: string) => lazyRouteComponent(load, name);

const authRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/auth",
  validateSearch: (s: Record<string, unknown>): AuthSearch => ({
    mode: s.mode === "signup" ? "signup" : s.mode === "login" ? "login" : undefined,
    invite: searchString(s.invite),
    email: searchString(s.email),
  }),
  component: lazyPage(() => import("./pages/AuthPage"), "AuthPage"),
});

const emailPages = () => import("./pages/EmailAuthPages");
const forgotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/forgot-password",
  component: lazyPage(emailPages, "ForgotPasswordPage"),
});
const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset-password",
  validateSearch: validateToken,
  component: lazyPage(emailPages, "ResetPasswordPage"),
});
const loginLinkRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login-link",
  validateSearch: validateToken,
  component: lazyPage(emailPages, "LoginLinkPage"),
});
const verifyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/verify-email",
  validateSearch: validateToken,
  component: lazyPage(emailPages, "VerifyEmailPage"),
});
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invite/$token",
  component: lazyPage(() => import("./pages/AcceptInvitePage"), "AcceptInvitePage"),
});

const pricingRoute = createRoute({ getParentRoute: () => rootRoute, path: "/pricing", component: lazyPage(() => import("./pages/PricingPage"), "PricingPage") });
const privacyRoute = createRoute({ getParentRoute: () => rootRoute, path: "/privacy", component: lazyPage(() => import("./pages/PrivacyPage"), "PrivacyPage") });
const termsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/terms", component: lazyPage(() => import("./pages/TermsPage"), "TermsPage") });
const refundRoute = createRoute({ getParentRoute: () => rootRoute, path: "/refund", component: lazyPage(() => import("./pages/RefundPolicyPage"), "RefundPolicyPage") });
const cookiesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/cookies", component: lazyPage(() => import("./pages/CookiePolicyPage"), "CookiePolicyPage") });

// The auth guard lives in DashboardPage so the lazy page can still be preloaded.
const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  validateSearch: validateDashboard,
  component: lazyRouteComponent(() => import("./pages/DashboardPage"), "DashboardPage"),
});

const tab = <P extends string>(path: P, load: () => Promise<any>, name: string) =>
  createRoute({
    getParentRoute: () => dashboardRoute,
    path,
    component: lazyRouteComponent(load, name),
    pendingComponent: TabPending,
  });

const dashboardIndex = createRoute({
  getParentRoute: () => dashboardRoute,
  path: "/",
  component: lazyRouteComponent(() => import("./components/dashboard/tabs/OverviewTab"), "OverviewTab"),
  pendingComponent: TabPending,
});

// Settings is a popup over the dashboard. Old links (Stripe, bookmarks) land here
// and are forwarded to /dashboard with the popup marker, keeping any billing result.
const settingsRedirect = <P extends string>(path: P) =>
  createRoute({
    getParentRoute: () => dashboardRoute,
    path,
    validateSearch: validateDashboard,
    beforeLoad: ({ search }) => {
      throw redirect({ to: "/dashboard", search: { ...search, settings: "1" }, replace: true });
    },
  });

const dashboardChildren = [
  dashboardIndex,
  tab("guide", () => import("./components/dashboard/tabs/LaunchGuideTab"), "LaunchGuideTab"),
  tab("playground", () => import("./components/dashboard/tabs/PlaygroundTab"), "PlaygroundTab"),
  tab("agent", () => import("./components/dashboard/tabs/AgentConfigTab"), "AgentConfigTab"),
  tab("inbox", () => import("./components/dashboard/tabs/InboxTab"), "InboxTab"),
  settingsRedirect("settings"),
  settingsRedirect("pages"),
  settingsRedirect("billing"),
  createRoute({
    getParentRoute: () => dashboardRoute,
    path: "knowledge",
    beforeLoad: () => {
      throw redirect({ to: "/dashboard/agent", replace: true });
    },
  }),
];

const routeTree = rootRoute.addChildren([
  indexRoute,
  pricingRoute,
  authRoute,
  forgotRoute,
  resetRoute,
  loginLinkRoute,
  verifyRoute,
  inviteRoute,
  privacyRoute,
  termsRoute,
  refundRoute,
  cookiesRoute,
  dashboardRoute.addChildren(dashboardChildren),
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultPendingMs: 200,
  defaultPendingMinMs: 300,
  defaultPendingComponent: RoutePending,
  parseSearch: (str) => Object.fromEntries(new URLSearchParams(str)),
  stringifySearch: (obj) => {
    const qs = new URLSearchParams(
      Object.entries(obj).flatMap(([k, v]) => (v === undefined || v === null || v === "" ? [] : [[k, String(v)]])),
    ).toString();
    return qs ? `?${qs}` : "";
  },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
