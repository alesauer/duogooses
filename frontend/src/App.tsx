import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { AppShell } from '@/components/AppShell';
import { Mascot } from '@/components/learning-ui/Mascot';
import { AuthPage } from '@/features/auth/AuthPage';
import { HomePage } from '@/features/home/HomePage';
import { LearnPage } from '@/features/learn/LearnPage';
import { LessonRunnerPage } from '@/features/learn/LessonRunnerPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { ReviewPage } from '@/features/review/ReviewPage';
import { isAuthorUser, useAuthStore } from '@/stores/authStore';

// Code-split heavier authoring & chart modules (RNF-021)
const ContentBuilderPage = lazy(() =>
  import('@/features/builder/ContentBuilderPage').then((m) => ({ default: m.ContentBuilderPage })),
);
const TeacherDashboardPage = lazy(() =>
  import('@/features/teacher/TeacherDashboardPage').then((m) => ({
    default: m.TeacherDashboardPage,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function FullPageLoader() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F7F8F5] p-6">
      <Mascot mood="happy" size="md" />
      <p className="mt-3 text-sm font-extrabold text-slate-500">Carregando...</p>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const initialized = useAuthStore((s) => s.initialized);
  if (!initialized) return <FullPageLoader />;
  if (!user) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function RequireAuthor({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!isAuthorUser(user)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const user = useAuthStore((s) => s.user);
  const reducedMotionPref = user?.preferences.reduced_motion ? 'always' : 'user';

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion={reducedMotionPref}>
        <BrowserRouter>
          <Suspense fallback={<FullPageLoader />}>
            <Routes>
              <Route path="/auth" element={<AuthPage />} />

              <Route
                path="/lesson/:lessonId"
                element={
                  <RequireAuth>
                    <LessonRunnerPage />
                  </RequireAuth>
                }
              />

              <Route
                element={
                  <RequireAuth>
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route path="/" element={<HomePage />} />
                <Route path="/learn" element={<LearnPage />} />
                <Route path="/review" element={<ReviewPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route
                  path="/builder"
                  element={
                    <RequireAuthor>
                      <ContentBuilderPage />
                    </RequireAuthor>
                  }
                />
                <Route
                  path="/teacher"
                  element={
                    <RequireAuthor>
                      <TeacherDashboardPage />
                    </RequireAuthor>
                  }
                />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  );
}
