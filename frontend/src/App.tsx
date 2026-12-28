import { SkeletonPage } from "./components/Skeleton";
import { lazy, ReactNode, Suspense, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router";
import { AuthProvider } from "./auth/AuthContext";
import { ThemeProvider } from "./theme/ThemeContext";
import { UndoToastProvider } from "./undo/UndoToastContext";
import { ConfirmProvider } from "./confirm/ConfirmContext";
import ErrorBoundary from "./components/ErrorBoundary";
import EditClashDialog from "./components/EditClashDialog";
import SessionEndedBar from "./components/SessionEndedBar";
import SiteSync from "./site/SiteSync";
import ProtectedRoute from "./auth/ProtectedRoute";
import AdminRoute from "./auth/AdminRoute";
import LoginPage from "./pages/LoginPage";

// Each page (and the charts, maps and PDF libraries it pulls in) is its own
// chunk, so the first load only downloads the page actually being opened.
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const ProjectDetailPage = lazy(() => import("./pages/ProjectDetailPage"));
const MonthlyReportViewPage = lazy(() => import("./pages/MonthlyReportViewPage"));
const ProjectCloseoutReportPage = lazy(() => import("./pages/ProjectCloseoutReportPage"));
const ProjectSummaryPage = lazy(() => import("./pages/ProjectSummaryPage"));
const CapitalWorksPage = lazy(() => import("./pages/CapitalWorksPage"));
const AdminSettingsPage = lazy(() => import("./pages/AdminSettingsPage"));
const SharedRecordPage = lazy(() => import("./pages/SharedRecordPage"));
const ContractorPortalPage = lazy(() => import("./contractor/PortalPages").then((m) => ({ default: m.ContractorPortalPage })));
const ContractorRecordPage = lazy(() => import("./contractor/PortalPages").then((m) => ({ default: m.ContractorRecordPage })));
const ContractorSetupPage = lazy(() => import("./contractor/PortalPages").then((m) => ({ default: m.ContractorSetupPage })));
const AdminContractorsPage = lazy(() => import("./contractor/AdminContractorsPage"));
const SitePage = lazy(() => import("./site/SitePage"));
const ApprovalsPage = lazy(() => import("./pages/ApprovalsPage"));
const GatewayChecklistsPage = lazy(() => import("./pages/GovernancePages").then((m) => ({ default: m.GatewayChecklistsPage })));
const AuditingChecklistPage = lazy(() => import("./pages/GovernancePages").then((m) => ({ default: m.AuditingChecklistPage })));
const TendersPage = lazy(() => import("./pages/TendersPage"));
const TenderReportPage = lazy(() => import("./pages/TenderReportPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const LessonsLearnedPage = lazy(() => import("./pages/LessonsLearnedPage"));
const ToolSuggestionsPage = lazy(() => import("./pages/ToolSuggestionsPage"));
const RecycleBinPage = lazy(() => import("./pages/RecycleBinPage"));
const AdminUsersPage = lazy(() => import("./pages/AdminUsersPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
const TaskTemplatesPage = lazy(() => import("./pages/TaskTemplatesPage"));

// Only the path, not ?tab= changes, so switching tabs doesn't jump the page.
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function PageFallback() {
  return (
    <div className="min-h-screen px-4 sm:px-6 lg:px-8 py-6 lg:pl-72">
      <SkeletonPage />
    </div>
  );
}

function PageErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}

function Protected({ children }: { children: ReactNode }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SiteSync />
        <UndoToastProvider>
          <ConfirmProvider>
            <ScrollToTop />
            <SessionEndedBar />
            <EditClashDialog />
            <PageErrorBoundary>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/share/:token" element={<SharedRecordPage />} />
                <Route path="/contractor" element={<ContractorPortalPage />} />
                <Route path="/contractor/setup/:token" element={<ContractorSetupPage />} />
                <Route path="/contractor/:type/:id" element={<ContractorRecordPage />} />
                {/* Site mode checks the sign-in itself: it has to open without signal. */}
                <Route path="/site" element={<SitePage />} />
                <Route path="/admin/contractors" element={<AdminRoute><AdminContractorsPage /></AdminRoute>} />
                <Route path="/" element={<Protected><DashboardPage /></Protected>} />
                <Route
                  path="/projects/:id"
                  element={<Protected><ProjectDetailPage /></Protected>}
                />
                <Route
                  path="/projects/:projectId/reports/:reportId"
                  element={<Protected><MonthlyReportViewPage /></Protected>}
                />
                <Route
                  path="/projects/:id/summary"
                  element={<Protected><ProjectSummaryPage /></Protected>}
                />
                <Route path="/tenders" element={<Protected><TendersPage /></Protected>} />
                <Route path="/projects/:id/tenders/:packageId/report" element={<Protected><TenderReportPage /></Protected>} />
                <Route
                  path="/gateways"
                  element={<Protected><GatewayChecklistsPage /></Protected>}
                />
                <Route
                  path="/auditing"
                  element={<Protected><AuditingChecklistPage /></Protected>}
                />
                <Route
                  path="/capital-works"
                  element={<Protected><CapitalWorksPage /></Protected>}
                />
                <Route
                  path="/approvals"
                  element={<Protected><ApprovalsPage /></Protected>}
                />
                <Route
                  path="/projects/:id/closeout-report"
                  element={<Protected><ProjectCloseoutReportPage /></Protected>}
                />
                <Route path="/reports" element={<Protected><ReportsPage /></Protected>} />
                <Route
                  path="/lessons-learned"
                  element={<Protected><LessonsLearnedPage /></Protected>}
                />
                <Route
                  path="/tool-suggestions"
                  element={<Protected><ToolSuggestionsPage /></Protected>}
                />
                <Route
                  path="/task-templates"
                  element={<Protected><TaskTemplatesPage /></Protected>}
                />
                <Route path="/recycle-bin" element={<Protected><RecycleBinPage /></Protected>} />
                <Route
                  path="/admin/settings"
                  element={
                    <AdminRoute>
                      <AdminSettingsPage />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/users"
                  element={
                    <AdminRoute>
                      <AdminUsersPage />
                    </AdminRoute>
                  }
                />
                <Route path="*" element={<Protected><NotFoundPage /></Protected>} />
              </Routes>
            </Suspense>
            </PageErrorBoundary>
          </ConfirmProvider>
        </UndoToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
