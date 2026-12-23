
import React, { useState } from "react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu, X } from "lucide-react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/providers/AuthProvider";
import { VenoLogo } from "@/components/ui/logo";
import { useTheme } from "@/providers/ThemeProvider";
import { LogOut, LogIn, Moon, Sun, UserCircle, Home, BookOpen, Trophy, Settings, User, LayoutDashboard, FileText, Library, Wifi, Flame } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { resolvePlayerAvatarUrl, resolvePlayerDisplayName } from "@/services/profileIdentityService";

interface MobileMenuProps {
  mainLinks: { name: string; path: string; external?: boolean }[];
}

const MobileMenu = ({ mainLinks }: MobileMenuProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);

  // App navigation links that were previously in AppNavigation.tsx
  const appLinks = [
    {
      name: 'Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
      requiresAuth: true
    },
    {
      name: 'CBT',
      path: '/cbt',
      icon: Home
    },
    {
      name: 'My Tests',
      path: '/cbt?tab=mytests',
      icon: BookOpen
    },
    {
      name: 'Analytics',
      path: '/cbt/analytics',
      icon: Trophy,
      requiresAuth: true
    },
    {
      name: 'Course Material',
      path: '/cbt/course-material-test',
      icon: FileText
    },
    {
      name: 'Offline Courses & Tests',
      path: '/cbt/offline-courses',
      icon: BookOpen
    },
    {
      name: 'Offline Library',
      path: '/cbt/library',
      icon: Library
    },
    {
      name: 'Data Rewards',
      path: '/cbt/data-rewards',
      icon: Wifi
    },
    {
      name: 'Streak Challenge',
      path: '/cbt/streak-challenge',
      icon: Flame,
      requiresAuth: true
    },
    {
      name: 'Settings',
      path: '/settings',
      icon: Settings
    },
    {
      name: 'Profile',
      path: '/profile',
      icon: User
    }
  ];

  const isActive = (path: string) => {
    if (path === '/cbt?tab=mytests') {
      return location.pathname === '/cbt' && location.search.includes('tab=mytests');
    }
    return location.pathname === path;
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success("Signed out successfully");
      setOpen(false);
      navigate("/");
    } catch (error) {
      toast.error("Error signing out");
    }
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const handleLinkClick = (path: string, requiresAuth?: boolean) => {
    if (requiresAuth && !user) {
      navigate('/auth');
    } else {
      navigate(path);
    }
    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden">
          <Menu size={24} />
          <span className="sr-only">Open menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[300px] sm:w-[400px]">
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between mb-6 mt-2">
            <button 
              onClick={() => handleLinkClick('/')} 
              className="flex items-center space-x-2"
            >
              <VenoLogo className="h-8 w-8" />
              <span className="font-bold text-xl">Veno</span>
            </button>
            <Button onClick={toggleTheme} variant="ghost" size="icon">
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </Button>
          </div>
          
          <div className="space-y-6 flex-1 overflow-y-auto">
            <div className="space-y-2">
              <h3 className="text-sm font-medium px-4">Main Navigation</h3>
              <nav className="flex flex-col space-y-1">
                {mainLinks.map((link) => (
                  link.external ? (
                    <a
                      key={link.name}
                      href={link.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setOpen(false)}
                      className="px-4 py-2 hover:bg-accent rounded-md transition-colors flex items-center"
                    >
                      {link.name}
                    </a>
                  ) : (
                    <button
                      key={link.name}
                      onClick={() => handleLinkClick(link.path)}
                      className={`px-4 py-2 hover:bg-accent rounded-md transition-colors flex items-center text-left w-full ${location.pathname === link.path ? 'bg-accent text-accent-foreground font-medium' : ''}`}
                    >
                      {link.name}
                    </button>
                  )
                ))}
              </nav>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium px-4">App Navigation</h3>
              <nav className="flex flex-col space-y-1">
                {appLinks.map((link) => (
                  <button
                    key={link.name}
                    onClick={() => handleLinkClick(link.path, link.requiresAuth)}
                    className={`flex items-center px-4 py-2 hover:bg-accent rounded-md transition-colors text-left w-full ${isActive(link.path) ? 'bg-accent text-accent-foreground font-medium' : ''}`}
                  >
                    {link.icon && <link.icon className="mr-2 h-5 w-5" />}
                    {link.name}
                  </button>
                ))}
              </nav>
            </div>
          </div>

          <div className="border-t py-4">
            {user ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleLinkClick('/profile')}
                  className="flex items-center gap-3 px-4 py-1.5 mb-2 w-full text-left rounded-md hover:bg-accent transition-colors"
                >
                  <Avatar className="h-10 w-10 border border-veno-primary/40 shrink-0">
                    <AvatarImage
                      src={resolvePlayerAvatarUrl(user)}
                      alt={resolvePlayerDisplayName(user)}
                      className="object-cover"
                    />
                    <AvatarFallback>
                      {resolvePlayerDisplayName(user).replace(/^@/, '')[0]?.toUpperCase() || "U"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{resolvePlayerDisplayName(user)}</p>
                    <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                  </div>
                </button>
                <Button
                  variant="ghost"
                  className="justify-start w-full"
                  onClick={handleSignOut}
                >
                  <LogOut className="h-5 w-5 mr-2" />
                  Sign Out
                </Button>
              </div>
            ) : (
              <Button 
                className="w-full"
                onClick={() => handleLinkClick('/auth')}
              >
                <LogIn className="h-4 w-4 mr-2" />
                Sign In
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default MobileMenu;
