import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Routes, Route, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/auth-api';
import { loginDestination } from './contexts/auth-session';
import { SerialProvider } from './contexts/SerialContext';
import { TelemetryProvider } from './contexts/TelemetryContext';
import { CloudProvider } from './contexts/CloudContext';
import TelemetryControls from './components/groundstation/TelemetryControls';
import Header from './components/layout/Header';
import LoadingScreen from './components/common/LoadingScreen';
import ScrollToTopButton from './components/common/ScrollToTopButton';
import NotFoundPage from './pages/NotFoundPage';
import LmsLayout from './components/classes/LmsLayout';
import LabEntry from './components/classes/LabEntry';
import { classRouteTarget } from './components/classes/class-route';

const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'));
const AdminLoginPage = lazy(() => import('./pages/AdminLoginPage'));
const AdminSignUpPage = lazy(() => import('./pages/AdminSignUpPage'));
const ClassesPage = lazy(() => import('./pages/ClassesPage'));
const ClassDetailPage = lazy(() => import('./pages/ClassDetailPage'));
const ClassCurriculumPage = lazy(() => import('./pages/ClassCurriculumPage'));
const ClassLearningPage = lazy(() => import('./pages/ClassLearningPage'));
const LearningPathPage = lazy(() => import('./pages/LearningPathPage'));
const QuestionBankPage = lazy(() => import('./pages/QuestionBankPage'));
const ClassProgressPage = lazy(() => import('./pages/ClassProgressPage'));
const ClassReportPage = lazy(() => import('./pages/ClassReportPage'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'));

const HomePage = lazy(() => import('./pages/HomePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const SignUpPage = lazy(() => import('./pages/SignUpPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const GroundStationPage = lazy(() => import('./pages/GroundStationPage'));
const LabQuestionsPage = lazy(() => import('./pages/LabQuestionsPage'));
const labLoaders = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => () => import(`./pages/Lab${i}.jsx`));
const labComponents = labLoaders.map((load) => lazy(load));
let legacyLabsWarmed = false;
function warmLegacyLabs() {
  if (legacyLabsWarmed) return;
  legacyLabsWarmed = true;
  labLoaders.forEach(load => { load(); });
}

const AUTH_ROUTES = ['/login', '/signup'];
const APP_ROUTES = ['/', '/profile', ...Array.from({ length: 9 }, (_, index) => `/lab${index}`), ...Array.from({ length: 9 }, (_, index) => `/lab${index}/questions`)];

function AuthPage({ children }) {
  const { loading, isAuthenticated, user } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (isAuthenticated) {
    if (user?.role === 'admin') return <Navigate to="/admin/dashboard" replace />;
    return <Navigate to={loginDestination(location.state?.from)} replace />;
  }
  return children;
}

function ProtectedServices() {
  const { loading, user } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!user && location.pathname !== '/lab0') return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  return <SerialProvider key={user?.id || 'guest'}><TelemetryProvider><CloudProvider><ServiceLayout /></CloudProvider></TelemetryProvider></SerialProvider>;
}

// Standalone window for Lab 5: owns its own Serial port (ground-station USB-TTL), separate from the lab's OBC port.
function GroundStationShell() {
  const { loading, user } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Its own telemetry store, decoded from what the ground station's LoRa module receives (Lab 7 widgets).
  return <SerialProvider key={user.id}><TelemetryProvider groundStation><main id="main-content" className="main-content"><Outlet /></main></TelemetryProvider></SerialProvider>;
}

function PublicLayout() {
  const location = useLocation();
  const normalizedPath = location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname;
  const isPreview = normalizedPath === '/preview';
  const isHome = normalizedPath === '/';
  // The home page renders its own in-flow top bar so it scrolls away with the page.
  return <SerialProvider>
    <div className={`app-container${isHome ? ' is-home' : ''}`}>
      {!isHome && <Header />}
      <main id="main-content" className={`main-content${isPreview ? ' is-lab-route' : ''}`}>
        <Outlet />
      </main>
    </div>
  </SerialProvider>;
}

function LegacyLabGate({ labId, children }) {
  const { classMode } = useAuth();
  if (classMode === null) return <LoadingScreen />;
  return classMode ? <LabEntry labId={labId}>{children}</LabEntry> : children;
}

function LegacyLabRoute({ labId }) {
  const { user } = useAuth();
  useEffect(() => { warmLegacyLabs(); }, []);
  const Component = Number.isInteger(labId) ? labComponents[labId] : null;
  if (!Component) return <NotFoundPage />;
  if (!user && labId === 0) return <ClassLearningPage experience />;
  return <LegacyLabGate labId={labId}><Component /></LegacyLabGate>;
}

// Runs before any /classes/:classId page fetches: "lab3" is the old lab alias, other non-numeric ids are a 404
// (React Router v6 cannot match a partial segment such as "lab:labId", so the API used to get "lab3" and answer 422).
function ClassIdGuard() {
  const location = useLocation();
  const target = classRouteTarget(location.pathname);
  if (target.kind === 'redirect') return <Navigate to={`${target.to}${location.search}`} replace />;
  if (target.kind === 'not-found') return <NotFoundPage />;
  return <Outlet />;
}

function ServiceLayout() {
  const location = useLocation();
  const normalizedPath = location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname;
  const isAuthRoute = AUTH_ROUTES.includes(normalizedPath);
  const isClassRoute = /^\/classes(?:\/\d+(?:\/(?:curriculum|learn|path|progress|report|labs\/[0-8]\/questions|lessons\/[^/]+\/questions))?)?$/.test(normalizedPath) || ['/admin/users', '/admin/dashboard'].includes(normalizedPath) || normalizedPath === '/preview';
  const isNotFoundRoute = !isAuthRoute && !isClassRoute && !APP_ROUTES.includes(normalizedPath);
  const isLabRoute = /^\/lab[0-8]$/.test(normalizedPath);
  const isClassLearningRoute = /^\/classes\/\d+\/learn$/.test(normalizedPath);
  const isInlineShellRoute = ['/profile', '/classes', '/admin/dashboard', '/admin/users'].includes(normalizedPath);

  // A 404 (e.g. /classes/abc) draws its own header and <main>.
  if (isNotFoundRoute) return <Suspense fallback={<LoadingScreen />}><Outlet /></Suspense>;
  return (
    <>
      <Suspense fallback={<LoadingScreen />}>
        <div className={`app-container${isInlineShellRoute ? ' is-home' : ''}`}>
          {!isAuthRoute && <a className="skip-link" href="#main-content">Bỏ qua đến nội dung chính</a>}
          {!isAuthRoute && !isInlineShellRoute && <Header />}
          <main id="main-content" className={isAuthRoute ? '' : `main-content${isLabRoute || isClassLearningRoute ? ' is-lab-route' : ''}`}>
            {!isAuthRoute && !isLabRoute && !isClassRoute && !isInlineShellRoute && <TelemetryControls />}
            <Outlet />
          </main>
        </div>
      </Suspense>
    </>
  );
}

export default function App() {
  return <Suspense fallback={<LoadingScreen />}><Routes>
    <Route path="/login" element={<AuthPage><LoginPage /></AuthPage>} />
    <Route path="/signup" element={<AuthPage><SignUpPage /></AuthPage>} />
    <Route path="/forgot-password" element={<AuthPage><ForgotPasswordPage /></AuthPage>} />
    <Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route path="/verify-email" element={<VerifyEmailPage />} />
    <Route path="/admin/login" element={<AdminLoginPage />} />
    <Route path="/admin/signup" element={<AdminSignUpPage />} />
    <Route element={<PublicLayout />}>
      <Route path="/" element={<HomePage />} />
      <Route element={<LmsLayout publicPreview />}>
        <Route path="/preview" element={<ClassLearningPage experience />} />
      </Route>
    </Route>
    <Route element={<GroundStationShell />}>
      <Route path="/groundstation" element={<GroundStationPage />} />
    </Route>
    <Route element={<ProtectedServices />}>
      <Route path="/profile" element={<ProfilePage />} />
      <Route element={<LmsLayout />}>
        <Route path="/classes" element={<ClassesPage />} />
        <Route element={<ClassIdGuard />}>
          <Route path="/classes/:classId" element={<ClassDetailPage />} />
          <Route element={<LmsLayout nested roles={['admin', 'teacher']} />}>
            <Route path="/classes/:classId/curriculum" element={<ClassCurriculumPage />} />
            <Route path="/classes/:classId/labs/:labId/questions" element={<QuestionBankPage />} />
            <Route path="/classes/:classId/lessons/:lessonId/questions" element={<QuestionBankPage />} />
            <Route path="/classes/:classId/progress" element={<ClassProgressPage />} />
            <Route path="/classes/:classId/report" element={<ClassReportPage />} />
          </Route>
          <Route path="/classes/:classId/learn" element={<ClassLearningPage experience={false} />} />
          <Route path="/classes/:classId/path" element={<LearningPathPage />} />
        </Route>
      </Route>
      <Route element={<LmsLayout roles={['admin']} />}>
        <Route path="/admin/users" element={<AdminUsersPage />} />
        <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
      </Route>
      {labComponents.map((_, labId) => (
        <Route key={labId} path={`/lab${labId}`} element={<LegacyLabRoute labId={labId} />} />
      ))}
      {labComponents.map((_, labId) => (
        <Route key={`questions-${labId}`} path={`/lab${labId}/questions`} element={<LegacyLabGate labId={labId}><LabQuestionsPage labId={labId} /></LegacyLabGate>} />
      ))}
    </Route>
    {/* Outside ProtectedServices: an unknown URL is a 404 for guests too, not a redirect to /login. */}
    <Route path="*" element={<NotFoundPage />} />
  </Routes><ScrollToTopButton /></Suspense>;
}
