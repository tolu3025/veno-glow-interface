import Index from "@/pages/Index";
import Services from "@/pages/Services";
import Contact from "@/pages/Contact";
import About from "@/pages/About";
import Pricing from "@/pages/Pricing";
import Testimonials from "@/pages/Testimonials";
import Portfolio from "@/pages/Portfolio";
import PortfolioItem from "@/pages/PortfolioItem";
import Team from "@/pages/Team";
import TeamMember from "@/pages/TeamMember";
import Faq from "@/pages/Faq";
import Terms from "@/pages/Terms";
import Privacy from "@/pages/Privacy";
import NotFound from "@/pages/NotFound";
import ComingSoon from "@/pages/ComingSoon";
import Maintenance from "@/pages/Maintenance";
import CbtPage from "@/pages/CbtPage";
import CreateTest from "@/pages/cbt/CreateTest";
import JambMode from "@/pages/cbt/JambMode";
import AiCreateTest from "@/pages/cbt/AiCreateTest";
import PastQuestions from "@/pages/cbt/PastQuestions";
import Library from "@/pages/cbt/Library";
import OfflineCourses from "@/pages/cbt/OfflineCourses";
import DataRewards from "@/pages/cbt/DataRewards";
import StreakChallenge from "@/pages/cbt/StreakChallenge";
import StreakChallengeLeaderboard from "@/pages/cbt/StreakChallengeLeaderboard";
import JambChallengeLeaderboard from "@/pages/cbt/JambChallengeLeaderboard";
import JoinChallenge from "@/pages/cbt/JoinChallenge";
import PaymentSuccess from "@/pages/payment/PaymentSuccess";
import PaymentFailed from "@/pages/payment/PaymentFailed";

export const routes = [
  {
    path: "/",
    element: <Index />,
  },
  {
    path: "/services",
    element: <Services />,
  },
  {
    path: "/contact",
    element: <Contact />,
  },
  {
    path: "/about",
    element: <About />,
  },
  {
    path: "/pricing",
    element: <Pricing />,
  },
  {
    path: "/testimonials",
    element: <Testimonials />,
  },
  {
    path: "/portfolio",
    element: <Portfolio />,
  },
  {
    path: "/portfolio/:id",
    element: <PortfolioItem />,
  },
  {
    path: "/team",
    element: <Team />,
  },
  {
    path: "/team/:id",
    element: <TeamMember />,
  },
  {
    path: "/faq",
    element: <Faq />,
  },
  {
    path: "/terms",
    element: <Terms />,
  },
  {
    path: "/privacy",
    element: <Privacy />,
  },
  {
    path: "/404",
    element: <NotFound />,
  },
  {
    path: "/coming-soon",
    element: <ComingSoon />,
  },
  {
    path: "/maintenance",
    element: <Maintenance />,
  },

  // CBT Routes
  {
    path: "/cbt",
    element: <CbtPage />,
  },
  {
    path: "/cbt/create",
    element: <CreateTest />,
  },
  {
    path: "/cbt/ai-create",
    element: <AiCreateTest />,
  },
  {
    path: "/cbt/jamb",
    element: <JambMode />,
  },
  {
    path: "/cbt/past-questions",
    element: <PastQuestions />,
  },
  {
    path: "/cbt/library",
    element: <Library />,
  },
  {
    path: "/cbt/offline-courses",
    element: <OfflineCourses />,
  },
  {
    path: "/cbt/data-rewards",
    element: <DataRewards />,
  },
  {
    path: "/cbt/streak-challenge",
    element: <StreakChallenge />,
  },
  {
    path: "/cbt/streak-leaderboard",
    element: <StreakChallengeLeaderboard />,
  },
  {
    path: "/cbt/jamb-challenge",
    element: <JambChallengeLeaderboard />,
  },
  {
    path: "/cbt/challenge/:shareCode",
    element: <JoinChallenge />,
  },
  
  // Payment Routes
  {
    path: "/payment/success",
    element: <PaymentSuccess />,
  },
  {
    path: "/payment/failed",
    element: <PaymentFailed />,
  },
  {
    path: "*",
    element: <NotFound />,
  },
];
