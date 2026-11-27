import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Wifi, BookOpen, GraduationCap, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { OfflineDataRewardCard } from '@/components/cbt/OfflineDataRewardCard';
import { useAuth } from '@/providers/AuthProvider';
import {
  NetworkDataClaim,
  OfflineStudyRewardService,
} from '@/services/offlineStudyRewardService';

const DataRewards: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [claims, setClaims] = useState<NetworkDataClaim[]>([]);

  useEffect(() => {
    if (!user?.id) return;
    OfflineStudyRewardService.getClaimHistory(user.id).then(setClaims);
  }, [user?.id]);

  return (
    <div className="container mx-auto px-4 py-6 max-w-4xl space-y-6 pb-20">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Wifi className="h-6 w-6 text-emerald-500" />
              Collated Network Data Rewards
            </h1>
            <p className="text-sm text-muted-foreground">
              Track your offline reading &amp; test hours and claim 500 MB per hour to MTN, Airtel, Glo, or 9mobile.
            </p>
          </div>
        </div>
      </div>

      <OfflineDataRewardCard
        page="offline-courses"
        activityType="reading"
        trackSession={false}
      />

      <div className="grid sm:grid-cols-2 gap-4">
        <Card className="cursor-pointer hover:border-veno-primary/50 transition-colors" onClick={() => navigate('/cbt/offline-courses')}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-veno-primary" />
              Study Offline Courses &amp; Tests
            </CardTitle>
            <CardDescription>
              Read Nigerian GST &amp; 100L+ courses or take CBT tests to collate 500 MB/hour.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" variant="outline">Open Offline Courses</Button>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:border-veno-primary/50 transition-colors" onClick={() => navigate('/cbt/library')}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-emerald-500" />
              Browse Offline Library
            </CardTitle>
            <CardDescription>
              Open downloaded materials and past questions while earning data rewards.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" variant="outline">Open Offline Library</Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-emerald-500" />
            Your Claim History
          </CardTitle>
          <CardDescription>All network data claims submitted from your study hours</CardDescription>
        </CardHeader>
        <CardContent>
          {claims.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No claims yet. Spend at least 12 minutes (100 MB) reading or testing in Offline Courses or Library, then click Claim Data above.
            </p>
          ) : (
            <div className="space-y-2">
              {claims.map((claim) => (
                <div key={claim.id} className="flex items-center justify-between p-3 rounded-lg border text-sm">
                  <div>
                    <p className="font-medium">
                      {claim.data_mb} MB ({claim.network_provider}) → {claim.phone_number}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {claim.hours_spent} hrs logged • {new Date(claim.created_at).toLocaleString()}
                    </p>
                  </div>
                  <Badge variant={claim.status === 'fulfilled' ? 'default' : 'secondary'} className="capitalize">
                    {claim.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default DataRewards;
