import { Suspense, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { BottomNav } from './BottomNav';
import { PageLoader } from '../common/PageLoader';
import { lazyPage, preloadPages } from '../../lib/lazyPage';
import { useFeedbackSheet } from '../../lib/feedback';
import { StartCards } from '../notifications/StartCards';
import { useFeatureFlags } from '../../contexts/FeatureFlagsContext';
import { useUserRole } from '../../hooks/useUserRole';
import { AlertTriangle } from 'lucide-react';

// Vorgeladen, damit sich das Fenster auch bei schlechtem Netz öffnet
const FeedbackSheet = lazyPage(() => import('../feedback/FeedbackSheet').then((m) => m.FeedbackSheet));

export const DashboardLayout = () => {
  const { isOpen: feedbackOpen } = useFeedbackSheet();
  const { features } = useFeatureFlags();
  const { isManager } = useUserRole();

  useEffect(preloadPages, []);

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900">
      {/* Desktop sidebar */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <Sidebar />
      </div>

      {/* Main content */}
      <div className="lg:pl-64 flex flex-col min-h-screen">
        <Header />
        
        <main className="flex-1 px-4 pb-4 pt-6 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </div>
        </main>

        <BottomNav />
        <StartCards />
        {feedbackOpen && <Suspense fallback={null}><FeedbackSheet /></Suspense>}

        {/* Maintenance Mode Indicator */}
        {isManager && features.maintenanceMode && (
          <div className="fixed bottom-24 right-4 z-30 lg:bottom-4">
            <div className="flex items-center space-x-2 bg-yellow-500 dark:bg-yellow-600 text-white px-4 py-2 rounded-lg shadow-lg">
              <AlertTriangle className="h-4 w-4" />
              <span className="text-sm font-medium">Wartungsmodus aktiv</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};