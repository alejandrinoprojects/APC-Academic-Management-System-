import { lazy, Suspense, type ReactNode } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { AppShell } from '@/components/layout';
import { useAuthStore } from '@/store';
import { VIEW_SLUGS } from './slugs';

const LoginLandingPage = lazy(() =>
  import('@/features/auth/LoginLandingPage').then((m) => ({ default: m.LoginLandingPage })),
);
const HomePage = lazy(() =>
  import('@/features/home').then((m) => ({ default: m.HomePage })),
);
const CurriculumHomePage = lazy(() =>
  import('@/features/curriculum/CurriculumHomePage').then((m) => ({ default: m.CurriculumHomePage })),
);
const CreateCurriculumPage = lazy(() =>
  import('@/features/curriculum/pages').then((m) => ({ default: m.CreateCurriculumPage })),
);
const CurriculumMapPage = lazy(() =>
  import('@/features/curriculum/pages').then((m) => ({ default: m.CurriculumMapPage })),
);
const CatalogPage = lazy(() =>
  import('@/features/curriculum/pages').then((m) => ({ default: m.CatalogPage })),
);
const SyllabusPage = lazy(() =>
  import('@/features/curriculum/pages').then((m) => ({ default: m.SyllabusPage })),
);
const CourseDetailPage = lazy(() =>
  import('@/features/curriculum/pages').then((m) => ({ default: m.CourseDetailPage })),
);
const SpreadsheetPage = lazy(() =>
  import('@/features/spreadsheet').then((m) => ({ default: m.SpreadsheetPage })),
);
const FlowchartPage = lazy(() =>
  import('@/features/flowchart').then((m) => ({ default: m.FlowchartPage })),
);
const PastCurriculumsPage = lazy(() =>
  import('@/features/flowchart').then((m) => ({ default: m.PastCurriculumsPage })),
);
const PastFlowchartPage = lazy(() =>
  import('@/features/flowchart').then((m) => ({ default: m.PastFlowchartPage })),
);
const ObeMatrixPage = lazy(() =>
  import('@/features/obe').then((m) => ({ default: m.ObeMatrixPage })),
);
const VersioningHistoryPage = lazy(() =>
  import('@/features/versioning/VersioningHistoryPage').then((m) => ({
    default: m.VersioningHistoryPage,
  })),
);
const CmoManagerPage = lazy(() =>
  import('@/features/ched/pages').then((m) => ({ default: m.CmoManagerPage })),
);
const CompliancePage = lazy(() =>
  import('@/features/ched/pages').then((m) => ({ default: m.CompliancePage })),
);
const DashboardPage = lazy(() =>
  import('@/features/dashboard').then((m) => ({ default: m.DashboardPage })),
);
const DelegationPage = lazy(() =>
  import('@/features/delegation/DelegationPage').then((m) => ({ default: m.DelegationPage })),
);
const RegistrarDocsPage = lazy(() =>
  import('@/features/registrar').then((m) => ({ default: m.RegistrarDocsPage })),
);
const AuditTrailPage = lazy(() =>
  import('@/features/audit/AuditTrailPage').then((m) => ({ default: m.AuditTrailPage })),
);
const SubsystemHostPage = lazy(() =>
  import('@/features/subsystem-host').then((m) => ({ default: m.SubsystemHostPage })),
);

function RouteFallback() {
  return (
    <div className="flex h-40 items-center justify-center text-xs font-medium text-slate-500">
      Loading workspace view...
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const location = useLocation();
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  return <>{children}</>;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

/**
 * Resolves all legacy program-scoped view slugs & aliases (e.g. /cpe/flowchart, /cpe/historical, /cpe/documents)
 * identically to js/spa_router.js.
 */
function ProgramViewResolver() {
  const { viewSlug } = useParams<{ programSlug: string; viewSlug: string }>();
  const normalized = VIEW_SLUGS[(viewSlug ?? '').toLowerCase()] ?? viewSlug;

  switch (normalized) {
    case 'flowchart':
      return <FlowchartPage />;
    case 'spreadsheet':
      return <SpreadsheetPage />;
    case 'curriculum-home':
      return <CurriculumHomePage />;
    case 'create-curriculum':
      return <CreateCurriculumPage />;
    case 'create-curriculum-map':
      return <CurriculumMapPage />;
    case 'versioning-history':
      return <VersioningHistoryPage />;
    case 'past-curriculums':
      return <PastCurriculumsPage />;
    case 'past-flowchart':
      return <PastFlowchartPage />;
    case 'dashboard':
      return <DashboardPage />;
    case 'obe':
      return <ObeMatrixPage />;
    case 'catalog':
      return <CatalogPage />;
    case 'syllabus':
      return <SyllabusPage />;
    case 'course':
      return <CourseDetailPage />;
    case 'registrar':
      return <RegistrarDocsPage />;
    case 'compliance':
      return <CompliancePage />;
    case 'delegation':
      return <DelegationPage />;
    case 'audit':
      return <AuditTrailPage />;
    case 'homePdProgramView':
      return <HomePage />;
    default:
      return <Navigate to="/" replace />;
  }
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route
            path="/login"
            element={
              <GuestOnly>
                <LoginLandingPage />
              </GuestOnly>
            }
          />

          <Route
            element={
              <RequireAuth>
                <AppShell />
              </RequireAuth>
            }
          >
            <Route index element={<HomePage />} />
            <Route path="/cmo-manager" element={<CmoManagerPage />} />
            <Route path="/audit" element={<AuditTrailPage />} />
            <Route path="/subsystem/:subsystemId" element={<SubsystemHostPage />} />
            <Route path="/:programSlug" element={<HomePage />} />
            <Route path="/:programSlug/:viewSlug" element={<ProgramViewResolver />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
