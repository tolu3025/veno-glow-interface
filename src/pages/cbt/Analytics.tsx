import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/providers/AuthProvider';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
} from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { BarChart3, Trophy, Clock, PieChart as PieChartIcon, ArrowUp, BookOpen, LogIn, Award } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { motion } from 'framer-motion';
import AppNavigation from '@/components/cbt/AppNavigation';
import { ensureUserProfile } from '@/utils/activityHelpers';
import { OfflineLibraryService } from '@/services/offlineLibraryService';
import { OfflineStudyRewardService, formatStudyDuration } from '@/services/offlineStudyRewardService';

interface UserTestAttempt {
  id: string;
  score: number;
  total_questions: number;
  time_taken: number;
  completed_at: string;
  test_id: string;
  user_id: string | null;
  subject: string;
  title: string;
}

interface SubjectStat {
  subject: string;
  attempts: number;
  avgScore: number;
  bestScore: number;
  totalQuestions: number;
}

interface UserTopTestStat {
  key: string;
  title: string;
  subject: string;
  attempts: number;
  avgScore: number;
  bestScore: number;
}

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

const AnalyticsPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [userAttempts, setUserAttempts] = useState<UserTestAttempt[]>([]);
  const [userPoints, setUserPoints] = useState(0);
  const [studySeconds, setStudySeconds] = useState(0);
  const [collatedMb, setCollatedMb] = useState(0);
  const [activeTab, setActiveTab] = useState('overview');
  const [isLoading, setIsLoading] = useState(true);

  const fetchPersonalAnalytics = useCallback(async () => {
    if (!user?.id) {
      setUserAttempts([]);
      setUserPoints(0);
      setStudySeconds(0);
      setCollatedMb(0);
      setIsLoading(false);
      return;
    }

    try {
      const [attemptsRes, profile, offlinePending, dataBalance] = await Promise.all([
        supabase
          .from('test_attempts')
          .select(`
            id,
            score,
            total_questions,
            time_taken,
            completed_at,
            test_id,
            user_id,
            subject,
            user_tests(title, subject)
          `)
          .eq('user_id', user.id)
          .order('completed_at', { ascending: false }),
        ensureUserProfile(user.id, user.email),
        OfflineLibraryService.getOfflineAttempts(),
        OfflineStudyRewardService.getOfflineDataBalance(user.id, 0, 'reading'),
      ]);

      if (attemptsRes.error) {
        console.error('Error fetching user test attempts:', attemptsRes.error);
      }

      const dbAttempts: UserTestAttempt[] = (attemptsRes.data || [])
        .filter((attempt) => (attempt.total_questions || 0) > 0)
        .map((attempt) => {
          const subjectLabel = attempt.subject || attempt.user_tests?.subject || 'General';
          const titleLabel =
            attempt.user_tests?.title ||
            (attempt.subject ? `${attempt.subject} Assessment` : 'Practice Assessment');
          return {
            id: attempt.id,
            score: attempt.score,
            total_questions: attempt.total_questions,
            time_taken: attempt.time_taken || 0,
            completed_at: attempt.completed_at || new Date().toISOString(),
            test_id: attempt.test_id || '',
            user_id: attempt.user_id,
            subject: subjectLabel,
            title: titleLabel,
          };
        });

      // Include any local unsynced offline attempts so user analytics always reflect offline work too
      const pendingOffline: UserTestAttempt[] = offlinePending
        .filter((a) => a.syncStatus === 'pending' && a.totalQuestions > 0)
        .map((a) => ({
          id: a.id,
          score: a.score,
          total_questions: a.totalQuestions,
          time_taken: a.timeTakenSeconds,
          completed_at: a.completedAt,
          test_id: a.testId,
          user_id: user.id,
          subject: `${a.courseCode} - ${a.courseName}`,
          title: `${a.courseCode} Offline Test (Pending Sync)`,
        }));

      const combined = [...pendingOffline, ...dbAttempts].sort(
        (a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime()
      );

      setUserAttempts(combined);
      setUserPoints(profile?.points || 0);
      setStudySeconds(dataBalance.totalSeconds);
      setCollatedMb(dataBalance.earnedMb);
    } catch (error) {
      console.error('Error loading personal analytics:', error);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, user?.email]);

  useEffect(() => {
    setIsLoading(true);
    void fetchPersonalAnalytics();

    if (!user?.id) return;

    const channel = supabase
      .channel(`user-analytics-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'test_attempts',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void fetchPersonalAnalytics();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, fetchPersonalAnalytics]);

  const averageScore = useMemo(() => {
    if (userAttempts.length === 0) return 0;
    const totalPct = userAttempts.reduce(
      (sum, a) => sum + (a.score / a.total_questions) * 100,
      0
    );
    return Math.round(totalPct / userAttempts.length);
  }, [userAttempts]);

  const highestScore = useMemo(() => {
    if (userAttempts.length === 0) return 0;
    return Math.max(...userAttempts.map((a) => Math.round((a.score / a.total_questions) * 100)));
  }, [userAttempts]);

  const avgTimeSeconds = useMemo(() => {
    if (userAttempts.length === 0) return 0;
    return Math.round(userAttempts.reduce((sum, a) => sum + a.time_taken, 0) / userAttempts.length);
  }, [userAttempts]);

  const subjectBreakdown = useMemo<SubjectStat[]>(() => {
    const map = new Map<string, { attempts: number; pctSum: number; best: number; totalQuestions: number }>();

    for (const attempt of userAttempts) {
      const pct = Math.round((attempt.score / attempt.total_questions) * 100);
      const curr = map.get(attempt.subject) || {
        attempts: 0,
        pctSum: 0,
        best: 0,
        totalQuestions: 0,
      };
      curr.attempts += 1;
      curr.pctSum += pct;
      curr.best = Math.max(curr.best, pct);
      curr.totalQuestions += attempt.total_questions;
      map.set(attempt.subject, curr);
    }

    return Array.from(map.entries())
      .map(([subject, stat]) => ({
        subject,
        attempts: stat.attempts,
        avgScore: Math.round(stat.pctSum / stat.attempts),
        bestScore: stat.best,
        totalQuestions: stat.totalQuestions,
      }))
      .sort((a, b) => b.attempts - a.attempts || b.avgScore - a.avgScore);
  }, [userAttempts]);

  const subjectDistribution = useMemo(
    () =>
      subjectBreakdown.slice(0, 6).map((s) => ({
        name: s.subject.length > 22 ? `${s.subject.slice(0, 20)}...` : s.subject,
        value: s.attempts,
      })),
    [subjectBreakdown]
  );

  const userMostTakenTests = useMemo<UserTopTestStat[]>(() => {
    const map = new Map<string, { title: string; subject: string; attempts: number; pctSum: number; best: number }>();

    for (const attempt of userAttempts) {
      const key = attempt.test_id || attempt.title;
      const pct = Math.round((attempt.score / attempt.total_questions) * 100);
      const curr = map.get(key) || {
        title: attempt.title,
        subject: attempt.subject,
        attempts: 0,
        pctSum: 0,
        best: 0,
      };
      curr.attempts += 1;
      curr.pctSum += pct;
      curr.best = Math.max(curr.best, pct);
      map.set(key, curr);
    }

    return Array.from(map.entries())
      .map(([key, stat]) => ({
        key,
        title: stat.title,
        subject: stat.subject,
        attempts: stat.attempts,
        avgScore: Math.round(stat.pctSum / stat.attempts),
        bestScore: stat.best,
      }))
      .sort((a, b) => b.attempts - a.attempts || b.bestScore - a.bestScore)
      .slice(0, 10);
  }, [userAttempts]);

  const trendData = useMemo(
    () =>
      [...userAttempts]
        .slice(0, 10)
        .reverse()
        .map((attempt) => ({
          name: attempt.title.length > 16 ? `${attempt.title.substring(0, 14)}...` : attempt.title,
          score: Math.round((attempt.score / attempt.total_questions) * 100),
        })),
    [userAttempts]
  );

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.08 },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 16 },
    visible: { opacity: 1, y: 0 },
  };

  if (!user) {
    return (
      <div className="pb-20 md:pb-6 md:pl-64">
        <AppNavigation />
        <Card className="max-w-lg mx-auto mt-10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-veno-primary" />
              Your Personal Analytics
            </CardTitle>
            <CardDescription>
              Sign in to view your individual CBT scores, subject mastery, study hours, and collated data rewards.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate('/auth')} className="bg-veno-primary text-white">
              <LogIn className="h-4 w-4 mr-2" />
              Sign In to View Analytics
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="pb-20 md:pb-6 md:pl-64">
      <AppNavigation />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
        <div>
          <div className="flex items-center">
            <BarChart3 className="h-6 w-6 mr-2 text-veno-primary" />
            <h1 className="text-2xl font-bold">My Performance Analytics</h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Personal test history, subject mastery, and study progress for {user.user_metadata?.full_name || user.email}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="bg-veno-primary/10 text-veno-primary border-veno-primary/20">
            <Award className="h-3.5 w-3.5 mr-1" /> {userPoints} Points
          </Badge>
          <Badge variant="outline" className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
            {collatedMb} MB Collated ({formatStudyDuration(studySeconds)})
          </Badge>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-veno-primary border-t-transparent" />
        </div>
      ) : (
        <Tabs defaultValue={activeTab} value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6">
            <TabsTrigger value="overview" className="data-[state=active]:bg-veno-primary/10 data-[state=active]:text-veno-primary">
              My Overview
            </TabsTrigger>
            <TabsTrigger value="tests" className="data-[state=active]:bg-veno-primary/10 data-[state=active]:text-veno-primary">
              Subject &amp; Course Analysis
            </TabsTrigger>
            <TabsTrigger value="trends" className="data-[state=active]:bg-veno-primary/10 data-[state=active]:text-veno-primary">
              My Test History ({userAttempts.length})
            </TabsTrigger>
          </TabsList>

          <motion.div variants={containerVariants} initial="hidden" animate="visible">
            <TabsContent value="overview" className="space-y-6">
              {/* Personal Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <motion.div variants={itemVariants}>
                  <Card className="bg-gradient-to-br from-blue-50 to-white dark:from-blue-950/30 dark:to-background border-veno-primary/20">
                    <CardContent className="p-6 flex items-center">
                      <div className="bg-veno-primary/10 p-3 rounded-full mr-4">
                        <Trophy className="h-8 w-8 text-veno-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Your Avg. Score</p>
                        <h3 className="text-2xl font-bold">{averageScore}%</h3>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>

                <motion.div variants={itemVariants}>
                  <Card className="bg-gradient-to-br from-purple-50 to-white dark:from-purple-950/30 dark:to-background border-veno-primary/20">
                    <CardContent className="p-6 flex items-center">
                      <div className="bg-veno-primary/10 p-3 rounded-full mr-4">
                        <BookOpen className="h-8 w-8 text-veno-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Your Tests Taken</p>
                        <h3 className="text-2xl font-bold">{userAttempts.length}</h3>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>

                <motion.div variants={itemVariants}>
                  <Card className="bg-gradient-to-br from-green-50 to-white dark:from-green-950/30 dark:to-background border-veno-primary/20">
                    <CardContent className="p-6 flex items-center">
                      <div className="bg-veno-primary/10 p-3 rounded-full mr-4">
                        <ArrowUp className="h-8 w-8 text-veno-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Your Best Score</p>
                        <h3 className="text-2xl font-bold">{highestScore}%</h3>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>

                <motion.div variants={itemVariants}>
                  <Card className="bg-gradient-to-br from-orange-50 to-white dark:from-orange-950/30 dark:to-background border-veno-primary/20">
                    <CardContent className="p-6 flex items-center">
                      <div className="bg-veno-primary/10 p-3 rounded-full mr-4">
                        <Clock className="h-8 w-8 text-veno-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Your Avg. Time</p>
                        <h3 className="text-2xl font-bold">{formatTime(avgTimeSeconds)}</h3>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              </div>

              {/* Personal Charts */}
              <div className="grid md:grid-cols-2 gap-6">
                <motion.div variants={itemVariants}>
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <PieChartIcon className="h-5 w-5 text-veno-primary" />
                        Your Subject Distribution
                      </CardTitle>
                      <CardDescription>Subjects and courses you have practiced</CardDescription>
                    </CardHeader>
                    <CardContent className="h-[300px]">
                      {subjectDistribution.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={subjectDistribution}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              outerRadius={100}
                              labelLine={false}
                              label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                            >
                              {subjectDistribution.map((entry, index) => (
                                <Cell key={`cell-${entry.name}-${index}`} fill={COLORS[index % COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip formatter={(value) => [`${value} tests`, 'Completed']} />
                          </PieChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <p className="text-muted-foreground">Complete a test to see your subject breakdown</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </motion.div>

                <motion.div variants={itemVariants}>
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <BarChart3 className="h-5 w-5 text-veno-primary" />
                        Your Recent Score Trend
                      </CardTitle>
                      <CardDescription>Your last {trendData.length || 0} completed tests</CardDescription>
                    </CardHeader>
                    <CardContent className="h-[300px]">
                      {trendData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trendData}>
                            <XAxis dataKey="name" />
                            <YAxis domain={[0, 100]} />
                            <Tooltip />
                            <Line
                              type="monotone"
                              dataKey="score"
                              stroke="#10b981"
                              strokeWidth={2}
                              dot={{ r: 4 }}
                              activeDot={{ r: 8 }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <p className="text-muted-foreground">No recent test scores recorded yet</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </motion.div>
              </div>
            </TabsContent>

            <TabsContent value="tests" className="space-y-6">
              {/* Subject Mastery Bar Chart + Breakdown */}
              <motion.div variants={itemVariants}>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <BarChart3 className="h-5 w-5 text-veno-primary" />
                      Your Subject Performance
                    </CardTitle>
                    <CardDescription>Average accuracy across subjects and courses you have taken</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {subjectBreakdown.length > 0 ? (
                      <div className="space-y-6">
                        <div className="h-[240px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={subjectBreakdown.slice(0, 8)}>
                              <XAxis dataKey="subject" tick={{ fontSize: 12 }} />
                              <YAxis domain={[0, 100]} />
                              <Tooltip formatter={(value) => [`${value}%`, 'Avg Score']} />
                              <Bar dataKey="avgScore" fill="#10b981" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>

                        <div className="overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Subject / Course</TableHead>
                                <TableHead>Attempts</TableHead>
                                <TableHead>Questions</TableHead>
                                <TableHead>Avg. Score</TableHead>
                                <TableHead>Best Score</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {subjectBreakdown.map((item) => (
                                <TableRow key={item.subject}>
                                  <TableCell className="font-medium">{item.subject}</TableCell>
                                  <TableCell>{item.attempts}</TableCell>
                                  <TableCell>{item.totalQuestions}</TableCell>
                                  <TableCell className="min-w-[140px]">
                                    <div className="flex items-center gap-2">
                                      <Progress value={item.avgScore} className="h-2 flex-1" />
                                      <span className="text-xs font-semibold">{item.avgScore}%</span>
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant="outline">{item.bestScore}%</Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                    ) : (
                      <p className="text-center py-8 text-muted-foreground">
                        No subject analytics yet. Complete a quiz or offline course test to see your breakdown.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </motion.div>

              <motion.div variants={itemVariants}>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Trophy className="h-5 w-5 text-yellow-500" />
                      Your Most Practiced Tests &amp; Courses
                    </CardTitle>
                    <CardDescription>Ranked by how many times you completed them</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {userMostTakenTests.length > 0 ? (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Rank</TableHead>
                            <TableHead>Test / Course</TableHead>
                            <TableHead>Subject</TableHead>
                            <TableHead>Your Attempts</TableHead>
                            <TableHead>Avg. Score</TableHead>
                            <TableHead>Best</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {userMostTakenTests.map((test, index) => (
                            <TableRow key={test.key}>
                              <TableCell>
                                <Badge variant="outline">#{index + 1}</Badge>
                              </TableCell>
                              <TableCell className="font-medium">{test.title}</TableCell>
                              <TableCell>{test.subject}</TableCell>
                              <TableCell>{test.attempts}</TableCell>
                              <TableCell>{test.avgScore}%</TableCell>
                              <TableCell>{test.bestScore}%</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    ) : (
                      <p className="text-center py-8 text-muted-foreground">No tests recorded for your account yet</p>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            </TabsContent>

            <TabsContent value="trends">
              <motion.div variants={itemVariants}>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <BarChart3 className="h-5 w-5 text-blue-500" />
                      Your Test History
                    </CardTitle>
                    <CardDescription>All recorded online and offline assessments on your account</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {userAttempts.length > 0 ? (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Test</TableHead>
                              <TableHead>Subject</TableHead>
                              <TableHead>Score</TableHead>
                              <TableHead>Time Taken</TableHead>
                              <TableHead>Date</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {userAttempts.map((attempt) => {
                              const scorePercent = Math.round((attempt.score / attempt.total_questions) * 100);
                              return (
                                <TableRow key={attempt.id}>
                                  <TableCell className="font-medium">{attempt.title}</TableCell>
                                  <TableCell>{attempt.subject}</TableCell>
                                  <TableCell>
                                    <Badge
                                      variant="outline"
                                      className={`${
                                        scorePercent >= 70
                                          ? 'bg-green-100 text-green-800 border-green-200'
                                          : scorePercent >= 50
                                          ? 'bg-yellow-100 text-yellow-800 border-yellow-200'
                                          : 'bg-red-100 text-red-800 border-red-200'
                                      }`}
                                    >
                                      {attempt.score}/{attempt.total_questions} ({scorePercent}%)
                                    </Badge>
                                  </TableCell>
                                  <TableCell>{formatTime(attempt.time_taken)}</TableCell>
                                  <TableCell>{new Date(attempt.completed_at).toLocaleDateString()}</TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    ) : (
                      <p className="text-center py-8 text-muted-foreground">No test attempts recorded yet</p>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            </TabsContent>
          </motion.div>
        </Tabs>
      )}
    </div>
  );
};

export default AnalyticsPage;
