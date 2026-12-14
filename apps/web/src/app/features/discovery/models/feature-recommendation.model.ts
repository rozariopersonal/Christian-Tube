export type DiscoveryCohort = 'treatment' | 'holdout';
export type DiscoverySurface = 'feed' | 'profile';
export type NudgeFeedbackAction = 'shown' | 'clicked' | 'dismissed';

export interface FeatureRecommendation {
  nudgeId: string;
  featureKey: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetRoute: string;
  iconName: string;
  triggerReason: string;
  cohort: DiscoveryCohort;
  hiddenGemScore: number;
}

export interface RecommendationsResponse {
  cohort: DiscoveryCohort;
  recommendations: FeatureRecommendation[];
}
