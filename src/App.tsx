import React, { useEffect } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, useNavigate, Navigate } from "react-router-dom";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { StreakProvider } from "@/providers/StreakProvider";
import { PWAProvider, usePWA } from "@/providers/PWAProvider";
import { StreakMissedDialog } from "@/components/streak/StreakMissedDialog";
import { StreakMilestoneDialog } from "@/components/streak/StreakMilestoneDialog";
import { RouteTracker } from "@/components/RouteTracker";
import { InstructionPopup } from "@/components/popups/InstructionPopup";
import { InstallPrompt } from "@/components/pwa/InstallPrompt";
import { initNativeAndroid } from "@/utils/nativeAndroid";
import AdminSetup from "@/components/AdminSetup";
import Index from "./pages/Index";
import CbtPage from "./pages/cbt/index";
import CreateTest from "./pages/cbt/CreateTest";
import AiCreateTest from "./pages/cbt/AiCreateTest";
import PastQuestions from "./pages/cbt/PastQuestions";
import QuizExplanations from "./pages/cbt/QuizExplanations";
import StreakChallenge from "./pages/cbt/StreakChallenge";
import StreakChallengeLeaderboard from "./pages/cbt/StreakChallengeLeaderboard";
import JoinChallenge from "./pages/cbt/JoinChallenge";
import ChallengeRoomPage from "./pages/cbt/ChallengeRoom";
import AiChat from "./pages/ai-tutorial/AiChat";
import AiResources from "./pages/ai-tutorial/AiResources";
import TakeTest from "./pages/cbt/TakeTest";
import TakeTestByCode from "./pages/cbt/TakeTestByCode";
import ManageTest from "./pages/cbt/ManageTest";
import Analytics from "./pages/cbt/Analytics";
import Library from "./pages/cbt/Library";
import OfflineCourses from "./pages/cbt/OfflineCourses";
import DataRewards from "./pages/cbt/DataRewards";
import Leaderboard from "./pages/cbt/Leaderboard";
import JambMode from "./pages/cbt/JambMode";
import JambChallengeLeaderboard from "./pages/cbt/JambChallengeLeaderboard";
import PracticeMode from "./pages/cbt/PracticeMode";
import CourseMaterialTest from "./pages/cbt/CourseMaterialTest";
import AdminCourseMaterials from "./pages/admin/AdminCourseMaterials";
import TutorialInfo from "./pages/TutorialInfo";
import TutorialCategoriesPage from "./pages/TutorialCategoriesPage";
import OrdersPage from "./pages/OrdersPage";
import Pricing from "./pages/Pricing";
import MarketplacePage from "./pages/MarketplacePage";

import NotFound from "./pages/NotFound";
import PaymentSuccess from "./pages/payment/PaymentSuccess";
import PaymentFailed from "./pages/payment/PaymentFailed";
import MainLayout from "./layouts/MainLayout";
import AuthPage from "./pages/AuthPage";
import ProtectedRoute from "./components/ProtectedRoute";
import SettingsPage from "./pages/SettingsPage";
import ProfilePage from "./pages/ProfilePage";
import DashboardPage from "./pages/DashboardPage";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import AdsPolicy from "./pages/AdsPolicy";
import UnderMaintenancePage from "./pages/UnderMaintenancePage";
import ContactPage from "./pages/ContactPage";
import ServicesPage from "./pages/ServicesPage";
import VideoPlayerPage from "./pages/VideoPlayerPage";
import StreakAnalyticsPage from "./pages/StreakAnalyticsPage";
import AIStudyAssistant from "./pages/AIStudyAssistant";
import VoiceTutorPage from "./pages/VoiceTutorPage";
import InstallPage from "./pages/InstallPage";

// PWA Pages
import PWAAuthPage from "./pages/pwa/PWAAuthPage";
import PWAHome from "./pages/pwa/PWAHome";

// Organization Exam pages
import OrgExamDashboard from "./pages/org-exam/index";
import CreateOrgExam from "./pages/org-exam/CreateExam";
import ManageOrgExam from "./pages/org-exam/ManageExam";
import TakeOrgExam from "./pages/org-exam/TakeExam";
import JoinOrgExam from "./pages/org-exam/JoinExam";
import ExamHistory from "./pages/org-exam/ExamHistory";

import "./functions/appendToActivities";

// Import admin pages
import AdminLayout from "./layouts/AdminLayout";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminQuestions from "./pages/admin/AdminQuestions";
import AdminPastQuestions from "./pages/admin/AdminPastQuestions";

import AdminUserManagement from "./pages/admin/AdminUserManagement";
import AdminDataRequests from "./pages/admin/AdminDataRequests";
import AdminWithdrawals from "./pages/admin/AdminWithdrawals";
import AssignAdmin from "./pages/admin/AssignAdmin";

// Create a new QueryClient instance but make sure it's outside of the component
// to prevent recreation on every render
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// PWA Root redirect component
const PWARootRedirect: React.FC = () => {
  const { isPWA } = usePWA();
  const { user, isLoading } = useAuth();
  const location = useLocation();

  // Only redirect from root path in PWA mode
  if (isPWA && location.pathname === '/') {
    if (isLoading) return null;
    if (user) {
      return <Navigate to="/pwa/home" replace />;
    }
    return <Navigate to="/pwa/auth" replace />;
  }

  return <Index />;
};

// Define AppRoutes as a separate component to avoid React Router issues
const AppRoutes = () => {
  const location = useLocation();
  
  // useEffect hook inside the functional component
  React.useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const referralCode = searchParams.get('ref');
    
    if (referralCode && location.pathname === '/') {
      sessionStorage.setItem('referralCode', referralCode);
      console.log('Storing referral code and redirecting to signup');
      window.location.href = '/signup?ref=' + referralCode;
    }
  }, [location]);

  // Determine whether to show instruction popups based on the current path
  const showTestInstructions = location.pathname === '/cbt';
  const showQuizInstructions = location.pathname === '/cbt' && location.search.includes('tab=quiz');

  return (
    <>
      <RouteTracker />
      <StreakMissedDialog />
      <StreakMilestoneDialog />
      
      {/* Test Creation Instruction Popup */}
      {showTestInstructions && (
        <InstructionPopup
          id="test-creation-instructions"
          title="Create Custom Tests"
          description={
            <div className="space-y-2">
              <p>Welcome to the CBT platform! Here's how to get started:</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Click "Create New Test" to build a custom assessment</li>
                <li>Add your own questions or import them from our question bank</li>
                <li>Set time limits and difficulty levels</li>
                <li>Share your test with others using the generated code</li>
              </ul>
            </div>
          }
          actionText="Create Test"
          actionUrl="/cbt/create"
        />
      )}
      
      {/* Quiz Instruction Popup */}
      {showQuizInstructions && (
        <InstructionPopup
          id="quiz-instructions"
          title="Take a Practice Quiz"
          description={
            <div className="space-y-2">
              <p>Practice makes perfect! Our quiz system helps you improve:</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Select your preferred subject and difficulty</li>
                <li>Answer generated questions to test your knowledge</li>
                <li>Track your progress over time</li>
                <li>Earn streak points for consistent practice</li>
              </ul>
            </div>
          }
          actionText="Start Quiz"
          actionUrl="/cbt?tab=quiz"
        />
      )}

      <Routes>
        {/* PWA Routes */}
        <Route path="/pwa/auth" element={<PWAAuthPage />} />
        <Route path="/pwa/home" element={
          <ProtectedRoute>
            <PWAHome />
          </ProtectedRoute>
        } />
        
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/signup" element={<AuthPage initialMode="signup" />} />
        <Route path="/install" element={<InstallPage />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms-of-service" element={<TermsOfService />} />
        <Route path="/ads-policy" element={<AdsPolicy />} />
        <Route path="/maintenance" element={<UnderMaintenancePage />} />
        <Route path="/services" element={<ServicesPage />} />
        
        {/* Payment routes */}
        <Route path="/payment/success" element={<PaymentSuccess />} />
        <Route path="/payment/failed" element={<PaymentFailed />} />
        
        {/* Public test routes - no auth required */}
        <Route path="/test/:shareCode" element={<TakeTestByCode />} />
        <Route path="/cbt/take/:testId" element={<TakeTest />} />
        <Route path="/cbt/leaderboard/:testId" element={<Leaderboard />} />
        
        {/* Organization Exam - public routes */}
        <Route path="/org-exam/join" element={<JoinOrgExam />} />
        <Route path="/org-exam/take/:accessCode" element={<TakeOrgExam />} />
        
        {/* Admin Routes - IMPORTANT: These must be outside the MainLayout */}
        <Route path="/admin" element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }>
          <Route index element={<AdminDashboard />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="user-management" element={<AdminUserManagement />} />
          <Route path="questions" element={<AdminQuestions />} />
          <Route path="past-questions" element={<AdminPastQuestions />} />
          <Route path="course-materials" element={<AdminCourseMaterials />} />
          <Route path="data-requests" element={<AdminDataRequests />} />
          <Route path="withdrawals" element={<AdminWithdrawals />} />
          <Route path="assign-admin" element={<AssignAdmin />} />
        </Route>
        
        <Route element={<MainLayout />}>
          {/* Public routes that don't require authentication */}
          <Route path="/" element={<PWARootRedirect />} />
          <Route path="/cbt/library" element={<Library />} />
          <Route path="/cbt/offline-courses" element={<OfflineCourses />} />
          <Route path="/cbt/data-rewards" element={<DataRewards />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/marketplace" element={<MarketplacePage />} />
          <Route path="/orders" element={
            <ProtectedRoute>
              <OrdersPage />
            </ProtectedRoute>
          } />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/cbt/jamb" element={<JambMode />} />
          <Route path="/cbt/jamb-challenge" element={<JambChallengeLeaderboard />} />
          <Route path="/cbt/practice" element={<PracticeMode />} />
          <Route path="/cbt/course-material-test" element={<CourseMaterialTest />} />
          <Route path="/ai-tutorial/chat" element={<AiChat />} />
          <Route path="/ai-tutorial/resources" element={<AiResources />} />
          <Route path="/tutorial/info" element={<TutorialInfo />} />
          <Route path="/tutorial/watch" element={<VideoPlayerPage />} />
          
          {/* AI Study Assistant route */}
          
          {/* AI Study Assistant route */}
          <Route path="/ai-assistant" element={<AIStudyAssistant />} />
          
          {/* Voice Tutor route */}
          <Route path="/voice-tutor" element={
            <ProtectedRoute>
              <VoiceTutorPage />
            </ProtectedRoute>
          } />
          
          {/* Streak analytics route */}
          <Route path="/streak-analytics" element={<StreakAnalyticsPage />} />
          
          {/* Protected routes that require authentication */}
          <Route path="/dashboard" element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt" element={
            <ProtectedRoute>
              <CbtPage />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/past-questions" element={
            <ProtectedRoute>
              <PastQuestions />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/create" element={
            <ProtectedRoute>
              <CreateTest />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/ai-create" element={
            <ProtectedRoute>
              <AiCreateTest />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/quiz/explanations" element={
            <ProtectedRoute>
              <QuizExplanations />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/edit/:testId" element={
            <ProtectedRoute>
              <CreateTest />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/manage/:testId" element={
            <ProtectedRoute>
              <ManageTest />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/stats/:testId" element={
            <ProtectedRoute>
              <ManageTest />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/analytics" element={
            <ProtectedRoute>
              <Analytics />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/streak-challenge" element={
            <ProtectedRoute>
              <StreakChallenge />
            </ProtectedRoute>
          } />
          
          <Route path="/cbt/streak-leaderboard" element={
            <ProtectedRoute>
              <StreakChallengeLeaderboard />
            </ProtectedRoute>
          } />
          
          {/* Challenge link & Open Game Room routes */}
          <Route path="/cbt/challenge/:shareCode" element={<JoinChallenge />} />
          <Route path="/cbt/room/:roomCode" element={<ChallengeRoomPage />} />
          
          <Route path="/settings" element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          } />
          
          <Route path="/profile" element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          } />
          
          {/* Organization Exam Routes - Protected */}
          <Route path="/org-exam" element={
            <ProtectedRoute>
              <OrgExamDashboard />
            </ProtectedRoute>
          } />
          
          <Route path="/org-exam/create" element={
            <ProtectedRoute>
              <CreateOrgExam />
            </ProtectedRoute>
          } />
          
          <Route path="/org-exam/manage/:examId" element={
            <ProtectedRoute>
              <ManageOrgExam />
            </ProtectedRoute>
          } />
          
          <Route path="/org-exam/history" element={
            <ProtectedRoute>
              <ExamHistory />
            </ProtectedRoute>
          } />
        </Route>
        
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
};

// App component as a proper React function component
const App = () => {
  useEffect(() => {
    return initNativeAndroid();
  }, []);

  return (
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <BrowserRouter>
            <AuthProvider>
              <PWAProvider>
                <StreakProvider>
                  <TooltipProvider>
                    <Toaster />
                    <Sonner />
                    <AdminSetup />
                    <InstallPrompt />
                    <AppRoutes />
                  </TooltipProvider>
                </StreakProvider>
              </PWAProvider>
            </AuthProvider>
          </BrowserRouter>
        </ThemeProvider>
      </QueryClientProvider>
    </React.StrictMode>
  );
};

export default App;
