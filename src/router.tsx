import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  RouterProvider,
  redirect,
  useRouterState,
  type RouteComponent,
} from "@tanstack/react-router";
import { publicDocumentQuery } from "@/api/document-queries";
import { AppShell } from "@/components/layout/AppShell";
import { ScreenBoundary } from "@/components/ErrorBoundary";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@/api/query-client";
import {
  buildingListQuery,
  complexListQuery,
  complexQuery,
  contractListQuery,
  customerListQuery,
  customerQuery,
  elevatorAttachmentsQuery,
  elevatorByQrQuery,
  elevatorListQuery,
  checklistTemplateQuery,
  elevatorQuery,
  invitationPreviewQuery,
  buildingQuery,
  contractQuery,
  userListQuery,
  userQuery,
  invitationListQuery,
  activeOwnerCountQuery,
  companyQuery,
  currentUserQuery,
  sessionListQuery,
  invoiceDraftListQuery,
  invoiceDraftQuery,
  quoteListQuery,
  quoteQuery,
  customerReportListQuery,
  portalAccountsQuery,
  inspectionDueQuery,
  inspectionListQuery,
  faultAttachmentsQuery,
  faultListQuery,
  faultQuery,
  plannedVisitListQuery,
  routeQuery,
  planSummaryQuery,
  notificationListQuery,
  notificationPreferencesQuery,
  visitAttachmentsQuery,
  visitListQuery,
  visitQuery,
  attentionQuery,
} from "@/api/queries";
import { elevatorHistoryParams } from "@/lib/visit";
import {
  elevatorPlanParams,
  homePath,
  myPlanParams,
  periodsForWeek,
} from "@/lib/plan";
import { todayIso } from "@/lib/date";
import { elevatorInspectionParams } from "@/lib/inspections";
import {
  ACTIVE_STATUSES,
  MY_ACTIVE_STATUSES,
  boardParams,
  myFaultParams,
} from "@/lib/faults";
import {
  SessionProvider,
  ensureSession,
  type SessionOverride,
} from "@/lib/session";
import { Toaster } from "@/components/ui/toaster";
import { UpdatePrompt } from "@/components/layout/UpdatePrompt";
import {
  PortalSessionProvider,
  ensurePortalSession,
  type PortalSessionOverride,
} from "@/lib/portal-session";
import {
  portalElevatorQuery,
  portalElevatorsQuery,
  portalFaultsQuery,
  portalInspectionsQuery,
  portalQuotesQuery,
  portalReportsQuery,
  portalEInvoicesQuery,
  portalVisitsQuery,
  type PortalMe,
} from "@/api/portal-queries";
import { canManagePortal } from "@/lib/portal";
import { canUseBilling } from "@/lib/billing";
import { canReadQuotes } from "@/lib/quotes";
import {
  canCollectInField,
  canReadLedger,
  defaultStatementRange,
} from "@/lib/ledger";
import {
  cashAccountsQuery,
  cashMovementsQuery,
  fieldCollectionsQuery,
  financeSummaryQuery,
  pocketQuery,
  ledgerAccountQuery,
  ledgerAccountsQuery,
  statementQuery,
  suppliersQuery,
} from "@/api/ledger-queries";
import { canReadReports, customerReportPanelParams } from "@/lib/reports";
import type { ListSearch } from "@/lib/list-search";
import type { Role } from "@/components/layout/nav-config";
import {
  auditLogListSearch,
  buildingListSearch,
  complexListSearch,
  contractListSearch,
  customerListSearch,
  elevatorListSearch,
  userListSearch,
  billingListSearch,
  quoteListSearch,
  ledgerAccountListSearch,
  reportListSearch,
  inspectionDueDays,
  inspectionDueSearch,
  faultListSearch,
  calendarSearch,
  planListParams,
  planListSearch,
  notificationListSearch,
  visitListParams,
  visitListSearch,
} from "@/screens/list-searches";
// The one screen that is not split.
//
// A signed-out visitor is sent here by `beforeLoad`, and that guard already
// costs a round trip asking whether they have a session. Splitting this screen
// would put its download *after* that answer comes back — two waits in series
// before anything is on screen, on the one route every signed-out visit passes
// through. It is a form with four controls; carrying it in the entry is cheaper
// than the round trip it saves.
import { LoginScreen } from "@/screens/LoginScreen";

/**
 * Every other screen, fetched when a route that uses it is entered.
 *
 * Statically imported, the thirty screens were one chunk that every visitor
 * downloaded in full — a technician who opens a lift, its detail page and the
 * scanner paid for the contract screens, the settings screens, the QR label
 * sheet, the audit trail and every form in the product before the first pixel
 * appeared. On a phone on a machine-room connection that is the largest single
 * thing between opening the app and using it.
 *
 * `lazyRouteComponent` rather than `React.lazy`: it hangs a `preload()` on the
 * component and the router calls it while the route loads, alongside the
 * loader's own fetch rather than after it. So the chunk arrives before the
 * render begins and nothing suspends — which is also why the render smoke
 * check, which awaits `router.load()` and then renders synchronously under
 * Node, still sees a resolved component rather than a thrown promise.
 *
 * The second argument names the export. Without it the helper reaches for
 * `default`, and none of these modules has one.
 */
const ElevatorListScreen = lazyRouteComponent(
  () => import("@/screens/ElevatorListScreen"),
  "ElevatorListScreen",
);
const ElevatorDetailScreen = lazyRouteComponent(
  () => import("@/screens/ElevatorDetailScreen"),
  "ElevatorDetailScreen",
);
const ElevatorFormScreen = lazyRouteComponent(
  () => import("@/screens/ElevatorFormScreen"),
  "ElevatorFormScreen",
);
const CustomerListScreen = lazyRouteComponent(
  () => import("@/screens/CustomerListScreen"),
  "CustomerListScreen",
);
const CustomerFormScreen = lazyRouteComponent(
  () => import("@/screens/CustomerFormScreen"),
  "CustomerFormScreen",
);
const CustomerDetailScreen = lazyRouteComponent(
  () => import("@/screens/CustomerDetailScreen"),
  "CustomerDetailScreen",
);
const ContactFormScreen = lazyRouteComponent(
  () => import("@/screens/ContactFormScreen"),
  "ContactFormScreen",
);
const AddressFormScreen = lazyRouteComponent(
  () => import("@/screens/AddressFormScreen"),
  "AddressFormScreen",
);
const ComplexListScreen = lazyRouteComponent(
  () => import("@/screens/ComplexListScreen"),
  "ComplexListScreen",
);
const ComplexFormScreen = lazyRouteComponent(
  () => import("@/screens/ComplexFormScreen"),
  "ComplexFormScreen",
);
const ComplexDetailScreen = lazyRouteComponent(
  () => import("@/screens/ComplexDetailScreen"),
  "ComplexDetailScreen",
);
const BuildingListScreen = lazyRouteComponent(
  () => import("@/screens/BuildingListScreen"),
  "BuildingListScreen",
);
const BuildingFormScreen = lazyRouteComponent(
  () => import("@/screens/BuildingFormScreen"),
  "BuildingFormScreen",
);
const ContractListScreen = lazyRouteComponent(
  () => import("@/screens/ContractListScreen"),
  "ContractListScreen",
);
const ContractDetailScreen = lazyRouteComponent(
  () => import("@/screens/ContractDetailScreen"),
  "ContractDetailScreen",
);
const ContractFormScreen = lazyRouteComponent(
  () => import("@/screens/ContractFormScreen"),
  "ContractFormScreen",
);
const UserListScreen = lazyRouteComponent(
  () => import("@/screens/UserListScreen"),
  "UserListScreen",
);
const InviteUserScreen = lazyRouteComponent(
  () => import("@/screens/InviteUserScreen"),
  "InviteUserScreen",
);
const UserDetailScreen = lazyRouteComponent(
  () => import("@/screens/UserDetailScreen"),
  "UserDetailScreen",
);
const AuditLogListScreen = lazyRouteComponent(
  () => import("@/screens/AuditLogListScreen"),
  "AuditLogListScreen",
);
const SettingsScreen = lazyRouteComponent(
  () => import("@/screens/SettingsScreen"),
  "SettingsScreen",
);
const MaintenanceFormSettingsScreen = lazyRouteComponent(
  () => import("@/screens/SettingsScreen"),
  "MaintenanceFormSettingsScreen",
);
const ImportSettingsScreen = lazyRouteComponent(
  () => import("@/screens/SettingsScreen"),
  "ImportSettingsScreen",
);
const PrinterSettingsScreen = lazyRouteComponent(
  () => import("@/screens/PrinterSettingsScreen"),
  "PrinterSettingsScreen",
);
const ProfileSettingsScreen = lazyRouteComponent(
  () => import("@/screens/SettingsScreen"),
  "ProfileSettingsScreen",
);
const QrLabelScreen = lazyRouteComponent(
  () => import("@/screens/QrLabelScreen"),
  "QrLabelScreen",
);
const ScanScreen = lazyRouteComponent(
  () => import("@/screens/ScanScreen"),
  "ScanScreen",
);
const QrResolveScreen = lazyRouteComponent(
  () => import("@/screens/QrResolveScreen"),
  "QrResolveScreen",
);
const VisitFormScreen = lazyRouteComponent(
  () => import("@/screens/VisitFormScreen"),
  "VisitFormScreen",
);
const VisitListScreen = lazyRouteComponent(
  () => import("@/screens/VisitListScreen"),
  "VisitListScreen",
);
const VisitDetailScreen = lazyRouteComponent(
  () => import("@/screens/VisitDetailScreen"),
  "VisitDetailScreen",
);
const OutboxScreen = lazyRouteComponent(
  () => import("@/screens/OutboxScreen"),
  "OutboxScreen",
);
const NotificationListScreen = lazyRouteComponent(
  () => import("@/screens/NotificationListScreen"),
  "NotificationListScreen",
);
const PlanScreen = lazyRouteComponent(
  () => import("@/screens/PlanScreen"),
  "PlanScreen",
);
const PlanCalendarScreen = lazyRouteComponent(
  () => import("@/screens/PlanCalendarScreen"),
  "PlanCalendarScreen",
);
const OfficeHomeScreen = lazyRouteComponent(
  () => import("@/screens/OfficeHomeScreen"),
  "OfficeHomeScreen",
);
const TodayScreen = lazyRouteComponent(
  () => import("@/screens/TechnicianPlanScreen"),
  "TodayScreen",
);
const WeekScreen = lazyRouteComponent(
  () => import("@/screens/TechnicianPlanScreen"),
  "WeekScreen",
);
const PublicFaultReportScreen = lazyRouteComponent(
  () => import("@/screens/PublicFaultReportScreen"),
  "PublicFaultReportScreen",
);
const PublicDocumentScreen = lazyRouteComponent(
  () => import("@/screens/PublicDocumentScreen"),
  "PublicDocumentScreen",
);
const FaultBoardScreen = lazyRouteComponent(
  () => import("@/screens/FaultBoardScreen"),
  "FaultBoardScreen",
);
const FaultDetailScreen = lazyRouteComponent(
  () => import("@/screens/FaultDetailScreen"),
  "FaultDetailScreen",
);
const FaultCreateScreen = lazyRouteComponent(
  () => import("@/screens/FaultCreateScreen"),
  "FaultCreateScreen",
);
const MyFaultsScreen = lazyRouteComponent(
  () => import("@/screens/MyFaultsScreen"),
  "MyFaultsScreen",
);
const InspectionDueScreen = lazyRouteComponent(
  () => import("@/screens/InspectionDueScreen"),
  "InspectionDueScreen",
);
const InspectionFormScreen = lazyRouteComponent(
  () => import("@/screens/InspectionFormScreen"),
  "InspectionFormScreen",
);
const PortalLayout = lazyRouteComponent(
  () => import("@/screens/portal/PortalLayout"),
  "PortalLayout",
);
const PortalLoginScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalAuthScreens"),
  "PortalLoginScreen",
);
const PortalAcceptScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalAuthScreens"),
  "PortalAcceptScreen",
);
const PortalPasswordResetScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalAuthScreens"),
  "PortalPasswordResetScreen",
);
const PortalPasswordResetConfirmScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalAuthScreens"),
  "PortalPasswordResetConfirmScreen",
);
const PortalHomeScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalHomeScreen"),
  "PortalHomeScreen",
);
const PortalElevatorScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalElevatorScreen"),
  "PortalElevatorScreen",
);
const PortalFaultsScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalFaultsScreen"),
  "PortalFaultsScreen",
);
const BillingListScreen = lazyRouteComponent(
  () => import("@/screens/BillingListScreen"),
  "BillingListScreen",
);
const BillingDetailScreen = lazyRouteComponent(
  () => import("@/screens/BillingDetailScreen"),
  "BillingDetailScreen",
);
const ReportListScreen = lazyRouteComponent(
  () => import("@/screens/ReportListScreen"),
  "ReportListScreen",
);
const FinanceHomeScreen = lazyRouteComponent(
  () => import("@/screens/finance/FinanceHomeScreen"),
  "FinanceHomeScreen",
);
const LedgerAccountListScreen = lazyRouteComponent(
  () => import("@/screens/finance/LedgerAccountListScreen"),
  "LedgerAccountListScreen",
);
const LedgerAccountDetailScreen = lazyRouteComponent(
  () => import("@/screens/finance/LedgerAccountDetailScreen"),
  "LedgerAccountDetailScreen",
);
const CashAccountsScreen = lazyRouteComponent(
  () => import("@/screens/finance/CashAccountsScreen"),
  "CashAccountsScreen",
);
const CashAccountMovementsScreen = lazyRouteComponent(
  () => import("@/screens/finance/CashAccountsScreen"),
  "CashAccountMovementsScreen",
);
const SuppliersScreen = lazyRouteComponent(
  () => import("@/screens/finance/SuppliersScreen"),
  "SuppliersScreen",
);
const MyCollectionsScreen = lazyRouteComponent(
  () => import("@/screens/finance/MyCollectionsScreen"),
  "MyCollectionsScreen",
);
const NotesScreen = lazyRouteComponent(() => import("@/screens/finance/NotesScreen"), "NotesScreen");
const CheckInsScreen = lazyRouteComponent(() => import("@/screens/CheckInsScreen"), "CheckInsScreen");
const ProjectsScreen = lazyRouteComponent(() => import("@/screens/ProjectsScreen"), "ProjectsScreen");
const AssistantScreen = lazyRouteComponent(() => import("@/screens/AssistantScreen"), "AssistantScreen");
const MessagesScreen = lazyRouteComponent(() => import("@/screens/messaging/MessagesScreen"), "MessagesScreen");
const FinanceReportsScreen = lazyRouteComponent(
  () => import("@/screens/finance/FinanceReportsScreen"),
  "FinanceReportsScreen",
);
const StockScreen = lazyRouteComponent(
  () => import("@/screens/stock/StockScreen"),
  "StockScreen",
);
const LedgerSettingsScreen = lazyRouteComponent(
  () => import("@/screens/finance/LedgerSettingsScreen"),
  "LedgerSettingsScreen",
);
const RepairQuoteListScreen = lazyRouteComponent(
  () => import("@/screens/RepairQuoteListScreen"),
  "RepairQuoteListScreen",
);
const RepairQuoteDetailScreen = lazyRouteComponent(
  () => import("@/screens/RepairQuoteDetailScreen"),
  "RepairQuoteDetailScreen",
);
const RepairQuoteFormScreen = lazyRouteComponent(
  () => import("@/screens/RepairQuoteFormScreen"),
  "RepairQuoteFormScreen",
);
const PortalQuotesScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalQuotesScreen"),
  "PortalQuotesScreen",
);
const PortalReportsScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalReportsScreen"),
  "PortalReportsScreen",
);
const PortalInvoicesScreen = lazyRouteComponent(
  () => import("@/screens/portal/PortalInvoicesScreen"),
  "PortalInvoicesScreen",
);
const RegisterScreen = lazyRouteComponent(
  () => import("@/screens/RegisterScreen"),
  "RegisterScreen",
);
const PasswordResetRequestScreen = lazyRouteComponent(
  () => import("@/screens/PasswordResetScreen"),
  "PasswordResetRequestScreen",
);
const PasswordResetConfirmScreen = lazyRouteComponent(
  () => import("@/screens/PasswordResetScreen"),
  "PasswordResetConfirmScreen",
);
const VerifyEmailScreen = lazyRouteComponent(
  () => import("@/screens/InvitationScreen"),
  "VerifyEmailScreen",
);
const InvitationScreen = lazyRouteComponent(
  () => import("@/screens/InvitationScreen"),
  "InvitationScreen",
);

/**
 * Set only by createRouterForPath, so the smoke test and the styleguide can
 * render the shell for a given role without a server. In the running
 * application this stays undefined and the provider restores the real session.
 */
let sessionOverride: SessionOverride | undefined;

/**
 * One client for the whole application.
 *
 * Created at module scope rather than inside the component: a client rebuilt on
 * re-render throws away every cached response, and the symptom is a screen that
 * refetches everything whenever an unrelated piece of state changes.
 */
export const queryClient = createQueryClient();

/** The portal's equivalent of `sessionOverride`, for the render check. */
let portalSessionOverride: PortalSessionOverride | undefined;

/**
 * One provider or the other, never both.
 *
 * The customer portal (M6) is a different principal with its own session.
 * Under /portal the staff provider is not mounted at all, so a portal page
 * never asks whether there is a staff session — no staff refresh call, no
 * staff token anywhere near it — and elsewhere the portal's provider is
 * absent, so a staff page never touches the portal's cookie.
 */
function RootProviders() {
  const inPortal = useRouterState({
    select: (state) =>
      state.location.pathname === "/portal" ||
      state.location.pathname.startsWith("/portal/"),
  });
  return (
    <QueryClientProvider client={queryClient}>
      {inPortal ? (
        <PortalSessionProvider override={portalSessionOverride}>
          <Outlet />
        </PortalSessionProvider>
      ) : (
        <SessionProvider override={sessionOverride}>
          <Outlet />
        </SessionProvider>
      )}
      <Toaster />
      <UpdatePrompt />
    </QueryClientProvider>
  );
}

const rootRoute = createRootRoute({ component: RootProviders });

const shellRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "shell",
  // Before the loaders, not inside the components. A component-level redirect
  // fires after the loader has already made the request a signed-out visitor
  // should never have made — which is exactly the storm this fixes.
  beforeLoad: async () => {
    if (sessionOverride) return;
    if (await ensureSession()) return;
    throw redirect({ to: "/login" });
  },
  // The boundary is inside the shell rather than around it, so a screen that
  // throws takes the screen down and nothing else: the sidebar and the topbar
  // are still on the page and the person can go somewhere that works. See
  // ErrorBoundary.tsx for why there is a second one above the whole router.
  component: () => (
    <AppShell>
      <ScreenBoundary>
        <Outlet />
      </ScreenBoundary>
    </AppShell>
  ),
});

interface LoaderContext {
  params: Record<string, string>;
  /** The route's validated search, when it declares one. */
  deps: { search: ListSearch };
}

type Loader = (context: LoaderContext) => Promise<unknown>;

/**
 * A screen, whether it sits in the entry chunk or is fetched when its route is
 * entered. The two are the same thing to a route: the lazy one carries a
 * `preload` the router calls before it renders anything.
 */
type Screen = RouteComponent;

/**
 * A route inside the application shell, optionally prefetching its data.
 *
 * The loader warms the query cache before the component renders, so the screen
 * reads from a populated cache instead of mounting empty and filling in. Two
 * things fall out of that: navigating to a record the user just came from is
 * instant, and the render smoke test — which already awaits `router.load()` —
 * gets real content rather than a page of skeletons.
 *
 * A loader that rejects is swallowed on purpose. The component runs the same
 * query and owns the error state; letting the loader throw would replace the
 * screen's own error handling with the router's, and the user would lose the
 * retry button along with the rest of the page.
 *
 * `validateSearch` is where a list route's filter, search and paging
 * parameters are typed and narrowed to what its endpoint accepts (spec 13).
 * The loader is keyed on that search through `loaderDeps`, so a link carrying
 * a filter prefetches the list it names rather than warming page one and then
 * fetching what was actually asked for.
 */
/**
 * A list, plus the count of the record it depends on when the list is empty.
 *
 * The empty state offers one of two things — "create the first one" or "you
 * need a customer first" — and which one is right depends on a fact neither the
 * list nor the route knows. Fetching it here rather than in the screen means the
 * answer is in the cache before the first paint, instead of the empty state
 * showing nothing for a beat and then deciding.
 *
 * Only asked when the list came back empty, and only ever one row: the count is
 * the whole answer.
 */
async function listAndParentCount(
  list: Promise<{ pagination: { total: number } }>,
  parent: () => Promise<unknown>,
) {
  const page = await list;
  if (page.pagination.total === 0) await parent();
}

/** Whether the signed-in role reads the ledger: the finance loaders fetch nothing otherwise. */
async function readsLedger(): Promise<boolean> {
  const role = sessionOverride
    ? sessionOverride.role
    : (await ensureSession())?.role;
  return canReadLedger(role ?? null);
}

function shellChild(
  path: string,
  component: Screen,
  loader?: Loader,
  validateSearch?: (raw: Record<string, unknown>) => ListSearch,
) {
  return createRoute({
    getParentRoute: () => shellRoute,
    path,
    component,
    validateSearch,
    loaderDeps: validateSearch
      ? ({ search }: { search: ListSearch }) => ({ search })
      : undefined,
    loader: loader
      ? (context) =>
          loader(context as unknown as LoaderContext).catch(() => undefined)
      : undefined,
  });
}

/**
 * The URL printed on every sticker (spec 11.2), and the one route that answers
 * two different people.
 *
 * Somebody signed in gets the scan-to-elevator flow inside the shell, as
 * before: resolving a token needs a session, because the endpoint is scoped to
 * the signed-in user's firm — the whole reason another firm's token answers
 * 404 instead of handing over a record. Somebody who is not — a resident at
 * the lift (M4) — gets the public fault report instead of a sign-in form they
 * have no account for.
 *
 * So it sits beside the shell rather than inside it: the shell's guard would
 * send the resident to /login. Its own guard asks the one question the shell's
 * asks — is there a session — through the same cached promise, and nothing
 * else: no refresh beyond that, and for the resident no request at all until
 * they press send.
 *
 * The screens are fetched in the loader, whichever one this visitor needs,
 * because they are rendered from inside a component rather than as the
 * route's own: the router preloads only the latter, and a screen still
 * downloading at render time would suspend instead of drawing.
 */
const qrRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/q/$token",
  beforeLoad: async () => ({
    signedIn: sessionOverride ? true : Boolean(await ensureSession()),
  }),
  loader: async ({ params, context }) => {
    if (!context.signedIn) {
      await PublicFaultReportScreen.preload?.();
      return;
    }
    // Prefetched so the screen names the lift on its first paint. The response
    // is small by design, and it arriving ahead of the thirty-one-field record
    // is what makes the wait a confirmation rather than a spinner. A failure is
    // the screen's to show, as everywhere else.
    await Promise.all([
      QrResolveScreen.preload?.(),
      queryClient
        .ensureQueryData(elevatorByQrQuery(params.token))
        .catch(() => undefined),
    ]);
  },
  component: QrRoute,
});

const publicDocumentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/d/$token",
  // Fetched in the loader so the page arrives as the document, or as the
  // answer that it is gone, rather than as a spinner.
  loader: ({ params }) =>
    Promise.all([
      PublicDocumentScreen.preload?.(),
      queryClient.prefetchQuery(publicDocumentQuery(params.token)),
    ]),
  component: PublicDocumentScreen,
});

function QrRoute() {
  const { signedIn } = qrRoute.useRouteContext();
  if (!signedIn) return <PublicFaultReportScreen />;
  return (
    <AppShell>
      <ScreenBoundary>
        <QrResolveScreen />
      </ScreenBoundary>
    </AppShell>
  );
}

/**
 * The customer's portal accounts, for the roles that may see them.
 *
 * The role comes from the session the shell's guard has already restored —
 * the cached answer, not a second call — so the two roles the server would
 * refuse are never sent a request whose only answer is a 403.
 */
/**
 * A contract's invoice drafts, for the roles that see money — asked only of
 * them, for the reason `prefetchPortalAccounts` below gives. The parameters
 * match the panel's, or the prefetch would warm a key nothing reads.
 */
async function prefetchContractDrafts(contractId: string) {
  const role = sessionOverride
    ? sessionOverride.role
    : (await ensureSession())?.role;
  if (!canUseBilling(role ?? null)) return;
  await queryClient.ensureQueryData(
    invoiceDraftListQuery({ contract: contractId, page_size: 6 }),
  );
}

/**
 * A customer's monthly reports, for the roles that read them — asked only of
 * them, for the reason `prefetchPortalAccounts` below gives.
 */
async function prefetchCustomerReports(customerId: string) {
  const role = sessionOverride
    ? sessionOverride.role
    : (await ensureSession())?.role;
  if (!canReadReports(role ?? null)) return;
  await queryClient.ensureQueryData(
    customerReportListQuery(customerReportPanelParams(customerId)),
  );
}

async function prefetchPortalAccounts(customerId: string) {
  const role = sessionOverride
    ? sessionOverride.role
    : (await ensureSession())?.role;
  if (!canManagePortal(role ?? null)) return;
  await queryClient.ensureQueryData(portalAccountsQuery(customerId));
}

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  // Where each person starts: a technician's day, everybody else's register.
  // The session is asked for here only to learn the role — the cached promise
  // the shell's guard awaits anyway — and a visitor without one is sent to
  // the register, whose guard sends them on to sign in.
  beforeLoad: async () => {
    const role = sessionOverride
      ? sessionOverride.role
      : (await ensureSession())?.role;
    throw redirect({ to: homePath(role as Role | undefined) });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  // Arriving at a sign-in form while signed in is a small confusion with an
  // obvious answer.
  beforeLoad: async () => {
    if (sessionOverride) return;
    const me = await ensureSession();
    if (me) throw redirect({ to: homePath(me.role as Role) });
  },
  component: LoginScreen,
});

/** Reachable with no session — these are how a person gets one. */
function publicRoute(path: string, component: Screen, loader?: Loader) {
  return createRoute({
    getParentRoute: () => rootRoute,
    path,
    component,
    loader: loader
      ? (context) =>
          loader(context as unknown as LoaderContext).catch(() => undefined)
      : undefined,
  });
}

/**
 * The component gallery, and the demo records it renders — in development only.
 *
 * It is a page for whoever is building the interface: every button, chip, field
 * and table state on one screen, next to the fixture rows that show what they
 * look like with real content in them. Nobody using the product has a reason to
 * open it, and until now everybody downloaded it anyway, fixtures included.
 *
 * The route is built inside the branch rather than merely hidden by it. `DEV`
 * is replaced with `false` at build time, so the whole expression folds away and
 * the `import()` inside it is never reached — the styleguide and
 * `demo-elevators.json` are not in the production build at all, not in the entry
 * and not in a chunk beside it. In development the branch is live and
 * `/styleguide` is a route like any other, which is how `npm run smoke` — a Vite
 * dev server under Node — still renders it across all four roles.
 */
const devRoutes = import.meta.env.DEV
  ? [
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/styleguide",
        component: lazyRouteComponent(
          () => import("@/styleguide/StyleGuide"),
          "StyleGuide",
        ),
      }),
    ]
  : [];

/**
 * The customer portal (M6): its own tree beside the staff one.
 *
 * The signed-out pages are reachable by anybody. The rest sit under a layout
 * whose guard asks the portal's own question — is there a portal session —
 * and sends a visitor without one to the portal's login, never the staff one.
 * A member of the firm signed in to the app is, to this guard, a visitor
 * without a portal session: they see the portal login.
 */
const portalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/portal",
});

function portalPublic(path: string, component: Screen) {
  return createRoute({
    getParentRoute: () => portalRoute,
    path,
    // Already signed in: the login and the reset pages have nothing to offer.
    beforeLoad: async () => {
      if (portalSessionOverride === "anonymous") return;
      if (portalSessionOverride || (await ensurePortalSession()))
        throw redirect({ to: "/portal" });
    },
    component,
  });
}

const portalShell = createRoute({
  getParentRoute: () => portalRoute,
  id: "portal-shell",
  beforeLoad: async () => {
    if (portalSessionOverride && portalSessionOverride !== "anonymous") return;
    if (portalSessionOverride !== "anonymous" && (await ensurePortalSession()))
      return;
    throw redirect({ to: "/portal/login" });
  },
  component: PortalLayout,
});

function portalChild(path: string, component: Screen, loader?: Loader) {
  return createRoute({
    getParentRoute: () => portalShell,
    path,
    component,
    // Swallowed like every staff loader: the screen owns its error state.
    loader: loader
      ? (context) =>
          loader(context as unknown as LoaderContext).catch(() => undefined)
      : undefined,
  });
}

const portalTree = portalRoute.addChildren([
  portalPublic("/login", PortalLoginScreen),
  // Accepting an invitation is reachable signed in or not: the link in the
  // e-mail is for whoever holds it, and it signs them in as that account.
  createRoute({
    getParentRoute: () => portalRoute,
    path: "/accept/$token",
    component: PortalAcceptScreen,
  }),
  portalPublic("/password-reset", PortalPasswordResetScreen),
  portalPublic("/password-reset/$token", PortalPasswordResetConfirmScreen),
  portalShell.addChildren([
    // Each screen's data warmed before it draws, the same keys the screens read.
    portalChild("/", PortalHomeScreen, async () => {
      await Promise.all([
        queryClient.ensureQueryData(portalElevatorsQuery()),
        queryClient.ensureQueryData(portalFaultsQuery()),
      ]);
    }),
    portalChild("/elevators/$id", PortalElevatorScreen, async ({ params }) => {
      await Promise.all([
        queryClient.ensureQueryData(portalElevatorQuery(params.id)),
        queryClient.ensureQueryData(
          portalVisitsQuery({ elevator: params.id, page_size: 12 }),
        ),
        queryClient.ensureQueryData(
          portalInspectionsQuery({ elevator: params.id, page_size: 10 }),
        ),
      ]);
    }),
    portalChild("/reports", PortalReportsScreen, () =>
      queryClient.ensureQueryData(portalReportsQuery()),
    ),
    portalChild("/invoices", PortalInvoicesScreen, () =>
      queryClient.ensureQueryData(portalEInvoicesQuery()),
    ),
    portalChild("/quotes", PortalQuotesScreen, () =>
      queryClient.ensureQueryData(portalQuotesQuery()),
    ),
    portalChild("/faults", PortalFaultsScreen, async () => {
      await Promise.all([
        queryClient.ensureQueryData(portalElevatorsQuery()),
        queryClient.ensureQueryData(portalFaultsQuery()),
      ]);
    }),
  ]),
]);

export const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  portalTree,
  qrRoute,
  // F3: a shared document, opened by its token alone. Outside the shell on
  // purpose: the building manager has no account and needs none.
  publicDocumentRoute,
  ...devRoutes,
  publicRoute("/register", RegisterScreen),
  publicRoute("/password-reset", PasswordResetRequestScreen),
  publicRoute("/password-reset/$token", PasswordResetConfirmScreen),
  // The three paths the e-mails point at. Until these existed an invitation
  // arrived, the person clicked, and the product answered with a 404.
  publicRoute("/verify-email/$token", VerifyEmailScreen),
  publicRoute("/invitation/$token", InvitationScreen, ({ params }) =>
    // Prefetched so the page arrives naming the firm that sent it. Somebody
    // deciding whether to trust a link asking for a password should not be
    // looking at a skeleton while they decide.
    queryClient.ensureQueryData(invitationPreviewQuery(params.token)),
  ),
  shellRoute.addChildren([
    shellChild(
      "/elevators",
      ElevatorListScreen,
      ({ deps }) =>
        listAndParentCount(
          queryClient.ensureQueryData(
            elevatorListQuery(elevatorListSearch.params(deps.search)),
          ),
          () =>
            queryClient.ensureQueryData(buildingListQuery({ page_size: 1 })),
        ),
      elevatorListSearch,
    ),
    shellChild("/elevators/$id", ElevatorDetailScreen, async ({ params }) => {
      const id = params.id;
      // The audit history is not prefetched: only owners and admins may read it, and
      // the route has no session to check. The component asks for it when the
      // role allows, which costs one request after paint on two roles out of
      // five rather than a guaranteed 403 on the other three.
      //
      // The visit history is, though. Every role that can open an elevator can
      // read its visits — the accountant can do neither — so this is not the
      // same bet.
      await Promise.all([
        queryClient.ensureQueryData(elevatorQuery(id)),
        queryClient.ensureQueryData(elevatorAttachmentsQuery(id)),
        queryClient.ensureQueryData(visitListQuery(elevatorHistoryParams(id))),
        // This month's plan row, for the same four roles the history serves.
        queryClient.ensureQueryData(
          plannedVisitListQuery(elevatorPlanParams(id)),
        ),
        // The inspection history, for the same four roles.
        queryClient.ensureQueryData(
          inspectionListQuery(elevatorInspectionParams(id)),
        ),
      ]);
    }),
    // The visit form needs the elevator for everything it draws first — its
    // name, its contract, whether it has a contract at all — so it is warmed
    // here, and a technician arriving from the elevator page finds it cached.
    shellChild(
      "/elevators/$id/visits/new",
      VisitFormScreen,
      async ({ params }) => {
        await Promise.all([
          queryClient.ensureQueryData(elevatorQuery(params.id)),
          // The firm's form, read afresh on every arrival: its `loaded_at` is
          // what the visit echoes. prefetch, not ensure — a role the server
          // refuses must still reach the screen that tells it so.
          queryClient.prefetchQuery(checklistTemplateQuery(params.id)),
        ]);
      },
    ),
    shellChild("/elevators/$id/faults/new", FaultCreateScreen, ({ params }) =>
      queryClient.ensureQueryData(elevatorQuery(params.id)),
    ),
    // The form needs the lift for its heading, and the lift's periodic
    // inspections for the follow-up picker; both at once.
    shellChild(
      "/elevators/$id/inspections/new",
      InspectionFormScreen,
      async ({ params }) => {
        await Promise.all([
          queryClient.ensureQueryData(elevatorQuery(params.id)),
          queryClient.ensureQueryData(
            inspectionListQuery({
              elevator: params.id,
              kind: "periodic",
              ordering: "-inspected_on",
              page_size: 20,
            }),
          ),
        ]);
      },
    ),
    shellChild("/elevators/new", ElevatorFormScreen),
    shellChild("/elevators/$id/edit", ElevatorFormScreen, ({ params }) =>
      queryClient.ensureQueryData(elevatorQuery(params.id)),
    ),
    shellChild("/customers/new", CustomerFormScreen),
    shellChild("/customers/$id/edit", CustomerFormScreen, ({ params }) =>
      queryClient.ensureQueryData(customerQuery(params.id)),
    ),
    // Both contact routes hang off the customer, and both load it: the create
    // form needs its name for the breadcrumb, and the edit form finds the
    // contact in the record rather than fetching it a second time.
    shellChild("/customers/$id/contacts/new", ContactFormScreen, ({ params }) =>
      queryClient.ensureQueryData(customerQuery(params.id)),
    ),
    shellChild(
      "/customers/$id/contacts/$contactId",
      ContactFormScreen,
      ({ params }) => queryClient.ensureQueryData(customerQuery(params.id)),
    ),
    // Same shape as the contact routes, for the saved addresses.
    shellChild(
      "/customers/$id/addresses/new",
      AddressFormScreen,
      ({ params }) => queryClient.ensureQueryData(customerQuery(params.id)),
    ),
    shellChild(
      "/customers/$id/addresses/$addressId",
      AddressFormScreen,
      ({ params }) => queryClient.ensureQueryData(customerQuery(params.id)),
    ),
    shellChild(
      "/customers",
      CustomerListScreen,
      ({ deps }) =>
        queryClient.ensureQueryData(
          customerListQuery(customerListSearch.params(deps.search)),
        ),
      customerListSearch,
    ),
    shellChild("/customers/$id", CustomerDetailScreen, async ({ params }) => {
      const id = params.id;
      // Fetched together rather than in sequence: the record and the two lists
      // beside it are one screen, and waterfalling them makes the page fill in
      // three visible steps.
      await Promise.all([
        queryClient.ensureQueryData(customerQuery(id)),
        queryClient.ensureQueryData(
          buildingListQuery({ customer: id, page_size: 100 }),
        ),
        queryClient.ensureQueryData(
          contractListQuery({ customer: id, page_size: 100 }),
        ),
        prefetchPortalAccounts(id),
        prefetchCustomerReports(id),
      ]);
    }),
    shellChild("/complexes/new", ComplexFormScreen),
    shellChild("/complexes/$id/edit", ComplexFormScreen, ({ params }) =>
      queryClient.ensureQueryData(complexQuery(params.id)),
    ),
    shellChild(
      "/complexes",
      ComplexListScreen,
      ({ deps }) =>
        listAndParentCount(
          queryClient.ensureQueryData(
            complexListQuery(complexListSearch.params(deps.search)),
          ),
          () =>
            queryClient.ensureQueryData(customerListQuery({ page_size: 1 })),
        ),
      complexListSearch,
    ),
    shellChild("/complexes/$id", ComplexDetailScreen, async ({ params }) => {
      const id = params.id;
      // The complex and the blocks inside it are one screen; fetching them in
      // sequence would make the page fill in two visible steps.
      await Promise.all([
        queryClient.ensureQueryData(complexQuery(id)),
        queryClient.ensureQueryData(
          buildingListQuery({ complex: id, page_size: 100 }),
        ),
      ]);
    }),
    shellChild(
      "/buildings",
      BuildingListScreen,
      ({ deps }) =>
        listAndParentCount(
          queryClient.ensureQueryData(
            buildingListQuery(buildingListSearch.params(deps.search)),
          ),
          () =>
            queryClient.ensureQueryData(customerListQuery({ page_size: 1 })),
        ),
      buildingListSearch,
    ),
    shellChild("/buildings/$id/edit", BuildingFormScreen, ({ params }) =>
      queryClient.ensureQueryData(buildingQuery(params.id)),
    ),
    shellChild("/buildings/new", BuildingFormScreen),
    shellChild(
      "/contracts",
      ContractListScreen,
      ({ deps }) =>
        listAndParentCount(
          queryClient.ensureQueryData(
            contractListQuery(contractListSearch.params(deps.search)),
          ),
          () =>
            queryClient.ensureQueryData(customerListQuery({ page_size: 1 })),
        ),
      contractListSearch,
    ),
    shellChild("/contracts/new", ContractFormScreen),
    shellChild("/contracts/$id/edit", ContractFormScreen, ({ params }) =>
      queryClient.ensureQueryData(contractQuery(params.id)),
    ),
    shellChild("/contracts/$id", ContractDetailScreen, async ({ params }) => {
      await Promise.all([
        queryClient.ensureQueryData(contractQuery(params.id)),
        prefetchContractDrafts(params.id),
      ]);
    }),
    shellChild("/qr-labels", QrLabelScreen),
    shellChild("/scan", ScanScreen),
    shellChild(
      "/users",
      UserListScreen,
      async ({ deps }) => {
        // Both halves of the page at once. The pending invitations are part of
        // this screen, not an afterthought: fetched after the table they would
        // appear a moment after the user had already decided it had finished
        // loading, which is how a section gets missed.
        await Promise.all([
          queryClient.ensureQueryData(
            userListQuery(userListSearch.params(deps.search)),
          ),
          queryClient.ensureQueryData(invitationListQuery()),
        ]);
      },
      userListSearch,
    ),
    // Declared before the dynamic sibling for readability; the router ranks a
    // static segment above a parameter either way.
    shellChild("/users/invite", InviteUserScreen),
    shellChild("/users/$id", UserDetailScreen, async ({ params }) => {
      const [user] = await Promise.all([
        queryClient.ensureQueryData(userQuery(params.id)),
        // The guard the screen consults before it offers to deactivate anyone.
        // Fetched with the record so the control does not appear and then
        // withdraw itself once the count arrives.
        queryClient.ensureQueryData(activeOwnerCountQuery()),
      ]);
      // Only a technician has assignments, and for them the panel is the point
      // of the page. The parameters match the ones the panel asks with, or the
      // prefetch would warm a key nothing reads.
      if (user.role === "technician") {
        await queryClient.ensureQueryData(
          customerListQuery({ page_size: 100, search: "" }),
        );
      }
    }),
    shellChild(
      "/audit-logs",
      AuditLogListScreen,
      undefined,
      auditLogListSearch,
    ),
    // The accountant's landing screen, so it is warmed before the first paint.
    shellChild(
      "/billing",
      BillingListScreen,
      ({ deps }) =>
        queryClient.ensureQueryData(
          invoiceDraftListQuery(billingListSearch.params(deps.search)),
        ),
      billingListSearch,
    ),
    // Every customer's report for a month; the bell's monthly notice links here.
    shellChild(
      "/reports",
      ReportListScreen,
      async ({ deps }) => {
        const role = sessionOverride
          ? sessionOverride.role
          : (await ensureSession())?.role;
        if (!canReadReports(role ?? null)) return;
        await queryClient.ensureQueryData(
          customerReportListQuery(reportListSearch.params(deps.search)),
        );
      },
      reportListSearch,
    ),
    shellChild("/billing/$id", BillingDetailScreen, ({ params }) =>
      queryClient.ensureQueryData(invoiceDraftQuery(params.id)),
    ),
    // F0, the ledger. Each screen says "restricted" itself to a role that may
    // not read it; the loaders warm only what the role can fetch.
    shellChild("/finance", FinanceHomeScreen, async () => {
      if (!(await readsLedger())) return;
      await queryClient.ensureQueryData(financeSummaryQuery("today"));
    }),
    shellChild(
      "/finance/accounts",
      LedgerAccountListScreen,
      async ({ deps }) => {
        const role = sessionOverride
          ? sessionOverride.role
          : (await ensureSession())?.role;
        if (!canReadLedger(role ?? null)) return;
        await queryClient.ensureQueryData(
          ledgerAccountsQuery(ledgerAccountListSearch.params(deps.search)),
        );
      },
      ledgerAccountListSearch,
    ),
    shellChild(
      "/finance/accounts/$id",
      LedgerAccountDetailScreen,
      async ({ params }) => {
        if (!(await readsLedger())) return;
        const { start, end } = defaultStatementRange();
        await Promise.all([
          queryClient.ensureQueryData(ledgerAccountQuery(params.id)),
          queryClient.ensureQueryData(statementQuery(params.id, start, end)),
        ]);
      },
    ),
    shellChild("/finance/cash", CashAccountsScreen, async () => {
      if (!(await readsLedger())) return;
      await queryClient.ensureQueryData(cashAccountsQuery());
    }),
    shellChild(
      "/finance/cash/$id",
      CashAccountMovementsScreen,
      async ({ params }) => {
        if (!(await readsLedger())) return;
        await Promise.all([
          queryClient.ensureQueryData(cashAccountsQuery()),
          queryClient.ensureQueryData(
            cashMovementsQuery(params.id, { page: 1, page_size: 50 }),
          ),
        ]);
      },
    ),
    shellChild("/finance/suppliers", SuppliersScreen, async () => {
      if (!(await readsLedger())) return;
      await queryClient.ensureQueryData(suppliersQuery());
    }),
    shellChild("/finance/settings", LedgerSettingsScreen),
    // F8: day-end, aging, staff collections and the maintenance matrix.
    shellChild("/finance/reports", FinanceReportsScreen),
    shellChild("/finance/notes", NotesScreen),
    // F10: the office's list of location check-ins.
    shellChild("/check-ins", CheckInsScreen),
    // F11: installation and modernisation projects.
    shellChild("/projects", ProjectsScreen),
    // F12: the assistant.
    shellChild("/assistant", AssistantScreen),
    shellChild("/messages", MessagesScreen),
    // F4: parts, stores and vans, purchases and the stock report.
    shellChild("/stock", StockScreen),
    shellChild("/my-collections", MyCollectionsScreen, async () => {
      const user = sessionOverride ? null : await ensureSession();
      const role = sessionOverride ? sessionOverride.role : user?.role;
      const userId = sessionOverride ? sessionOverride.userId : user?.id;
      if (!userId || !canCollectInField(role ?? null)) return;
      await Promise.all([
        queryClient.ensureQueryData(pocketQuery()),
        queryClient.ensureQueryData(
          fieldCollectionsQuery({
            page: 1,
            page_size: 25,
            collected_by: userId,
          }),
        ),
      ]);
    }),
    shellChild(
      "/repair-quotes",
      RepairQuoteListScreen,
      async ({ deps }) => {
        const role = sessionOverride
          ? sessionOverride.role
          : (await ensureSession())?.role;
        if (!canReadQuotes(role ?? null)) return;
        await queryClient.ensureQueryData(
          quoteListQuery(quoteListSearch.params(deps.search)),
        );
      },
      quoteListSearch,
    ),
    // Opened from the defect it fixes (?nonconformity=) or from a lift (?elevator=).
    shellChild("/repair-quotes/new", RepairQuoteFormScreen),
    shellChild("/repair-quotes/$id", RepairQuoteDetailScreen, ({ params }) =>
      queryClient.ensureQueryData(quoteQuery(params.id)),
    ),
    shellChild("/repair-quotes/$id/edit", RepairQuoteFormScreen, ({ params }) =>
      queryClient.ensureQueryData(quoteQuery(params.id)),
    ),
    shellChild(
      "/inspections",
      InspectionDueScreen,
      ({ deps }) =>
        queryClient.ensureQueryData(
          inspectionDueQuery(inspectionDueDays(deps.search)),
        ),
      inspectionDueSearch,
    ),
    // The board: one request per active status when no status is chosen, the
    // same keys the screen reads (see FaultBoardScreen), or one paged list.
    shellChild(
      "/faults",
      FaultBoardScreen,
      async ({ deps }) => {
        const params = faultListSearch.params(deps.search);
        const { status, page: _page, page_size: _size, ...narrowing } = params;
        if (status) {
          await queryClient.ensureQueryData(
            faultListQuery({
              ...params,
              ordering: "priority_rank,reported_at",
            }),
          );
          return;
        }
        await Promise.all(
          ACTIVE_STATUSES.map((one) =>
            queryClient.ensureQueryData(
              faultListQuery(boardParams(narrowing, one)),
            ),
          ),
        );
      },
      faultListSearch,
    ),
    shellChild("/faults/$id", FaultDetailScreen, async ({ params }) => {
      // The record and its photos are one page.
      await Promise.all([
        queryClient.ensureQueryData(faultQuery(params.id)),
        queryClient.ensureQueryData(faultAttachmentsQuery(params.id)),
      ]);
    }),
    // The request names the signed-in technician, so the loader asks the
    // session for who that is — the cached answer the shell's guard has
    // already awaited, not a second call. Nobody else has this list.
    shellChild("/my-faults", MyFaultsScreen, async () => {
      const me = sessionOverride
        ? { id: sessionOverride.userId, role: sessionOverride.role }
        : await ensureSession();
      if (!me?.id || me.role !== "technician") return;
      const id = me.id;
      await Promise.all(
        MY_ACTIVE_STATUSES.map((status) =>
          queryClient.ensureQueryData(
            faultListQuery(myFaultParams(id, status)),
          ),
        ),
      );
    }),
    // The office's month. The summary is the whole month whatever the table
    // is narrowed to, so it is keyed on the period alone.
    shellChild(
      "/plan",
      PlanScreen,
      async ({ deps }) => {
        const params = planListParams(deps.search);
        await Promise.all([
          queryClient.ensureQueryData(plannedVisitListQuery(params)),
          queryClient.ensureQueryData(
            planSummaryQuery({ period: params.period }),
          ),
        ]);
      },
      planListSearch,
    ),
    // The same rows by day and technician. No loader: a week is two periods
    // and a tray, fetched page by page, and the list is a click away.
    shellChild("/plan/calendar", PlanCalendarScreen, undefined, calendarSearch),
    // A technician's landing screen, so it is warmed before the first paint.
    // The week is not: it may be two months, and is one tap away.
    // Today is the route; the week's month lists are warmed beside it, so
    // "Bu hafta" — one tap away — opens without a wait. A week that starts in
    // last month needs both months, or it opens on a skeleton.
    shellChild("/today", TodayScreen, async () => {
      await Promise.all([
        queryClient.ensureQueryData(
          routeQuery({ technician: "me", date: todayIso() }),
        ),
        ...periodsForWeek(todayIso()).map((period) =>
          queryClient.ensureQueryData(
            plannedVisitListQuery(myPlanParams(period)),
          ),
        ),
      ]);
    }),
    shellChild("/week", WeekScreen),
    // The office's landing screen, warmed before the first paint like /today.
    shellChild("/home", OfficeHomeScreen, () =>
      queryClient.ensureQueryData(attentionQuery()),
    ),
    // No loader: what it lists lives on this device, not on the server.
    shellChild("/outbox", OutboxScreen),
    shellChild(
      "/maintenance-visits",
      VisitListScreen,
      ({ deps }) =>
        queryClient.ensureQueryData(
          visitListQuery(visitListParams(deps.search)),
        ),
      visitListSearch,
    ),
    shellChild(
      "/maintenance-visits/$id",
      VisitDetailScreen,
      async ({ params }) => {
        // The record and its photos are one page; in sequence they would fill
        // in as two visible steps.
        await Promise.all([
          queryClient.ensureQueryData(visitQuery(params.id)),
          queryClient.ensureQueryData(visitAttachmentsQuery(params.id)),
        ]);
      },
    ),
    // The company record only. The signed-in user's own details belong to the
    // profile tab, which is a route of its own — prefetching them here would
    // mean a request on every visit for a panel most visits never open.
    //
    // Declared before the tab beneath it for readability; the router ranks the
    // static segment above nothing at all either way.
    shellChild("/settings", SettingsScreen, () =>
      queryClient.ensureQueryData(companyQuery()),
    ),
    // The person, and the devices they are signed in on. Both at once: the
    // session list is the evidence that a password change did what it said,
    // and a list that arrives after the form has already been read is a list
    // nobody looks at twice.
    // The firm's maintenance form. prefetch, not ensure: a refusal belongs on
    // the screen, not in the router's error boundary.
    shellChild(
      "/settings/maintenance-form",
      MaintenanceFormSettingsScreen,
      () => queryClient.prefetchQuery(checklistTemplateQuery()),
    ),
    // F13: spreadsheet import.
    shellChild("/settings/import", ImportSettingsScreen),
    // F2: this phone's printer; kept in the browser, so nothing to prefetch.
    shellChild("/settings/printer", PrinterSettingsScreen),
    shellChild("/settings/profile", ProfileSettingsScreen, async () => {
      await Promise.all([
        queryClient.ensureQueryData(currentUserQuery()),
        queryClient.ensureQueryData(sessionListQuery()),
        // The e-mail choices are the last section of the tab. Warmed with the
        // rest so the checkboxes arrive already holding what was stored.
        queryClient.ensureQueryData(notificationPreferencesQuery()),
      ]);
    }),
    // Every role has notifications, each person their own, so there is no
    // role to gate on and the prefetch is never a guaranteed refusal.
    shellChild(
      "/notifications",
      NotificationListScreen,
      ({ deps }) =>
        queryClient.ensureQueryData(
          notificationListQuery(notificationListSearch.params(deps.search)),
        ),
      notificationListSearch,
    ),
  ]),
]);

// The page scrolls the document now (see AppShell), so the router can do what
// a browser does: put each page back where it was on back/forward, and start a
// new page at the top.
declare module "@tanstack/history" {
  interface HistoryState {
    /** Set by the customer create form when the billing address request failed. */
    addressNotSaved?: boolean;
  }
}

export const router = createRouter({ routeTree, scrollRestoration: true });

export { RouterProvider };

/**
 * Builds a router pinned to one path, optionally as a given role. Used by the
 * render smoke test so every route is exercised through the real tree — and so
 * router internals come from this module graph rather than a second copy, which
 * would break React context.
 *
 * The role matters: sidebars, columns and whole sections are hidden per role,
 * so rendering only one of them leaves the others untested.
 */
export function createRouterForPath(path: string, role?: Role) {
  portalSessionOverride = undefined;
  sessionOverride = role
    ? {
        role,
        fullName: "Test User",
        companyName: "Test Company",
        // Matches one fixture user and not the others, so a smoke render covers
        // both sides of every "is this me?" branch on the user screens.
        userId: "u2",
      }
    : undefined;
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
}

/**
 * A router pinned to a portal path, signed in to the portal as the account the
 * caller hands over, or signed out (`null`) — for the render check, which has
 * no server to restore a portal session from. The account comes from the
 * caller's fixtures rather than living here, so no demo data ships in the
 * application. The staff session is left unset either way: a portal page must
 * render without one.
 */
export function createRouterForPortalPath(path: string, me: PortalMe | null) {
  sessionOverride = undefined;
  portalSessionOverride = me ? { me } : "anonymous";
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
}
