import { Suspense, lazy, useEffect } from "react";
import { Navigate, Routes, Route } from "react-router-dom";
import { DashboardPage } from "./components/dashboard/DashboardPage";
import { useSettingsStore } from "./stores/settingsStore";

const WorkspacePage = lazy(() =>
  import("./components/workspace/WorkspacePage").then((m) => ({
    default: m.WorkspacePage,
  })),
);
function LoadingFallback() {
  return (
    <div className="flex h-full items-center justify-center bg-background">
      <div className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-foreground" />
    </div>
  );
}

export function App() {
  const uiTheme = useSettingsStore((s) => s.uiTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(uiTheme);
    root.style.colorScheme = uiTheme;
  }, [uiTheme]);

  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route
        path="/project/:projectId"
        element={
          <Suspense fallback={<LoadingFallback />}>
            <WorkspacePage />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
