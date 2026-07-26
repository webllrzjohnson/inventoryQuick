export const PLANS = ["free", "pro", "team"] as const;
export type Plan = (typeof PLANS)[number];

export interface PlanLimits {
  maxBuildings: number;
  maxUsers: number;
  maxActiveItems: number;
  showAds: boolean;
  photoAttachments: boolean;
  advancedExports: boolean;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    maxBuildings: 1,
    maxUsers: 1,
    maxActiveItems: 200,
    showAds: true,
    photoAttachments: false,
    advancedExports: false,
  },
  pro: {
    maxBuildings: Number.MAX_SAFE_INTEGER,
    maxUsers: 1,
    maxActiveItems: 5000,
    showAds: false,
    photoAttachments: true,
    advancedExports: true,
  },
  team: {
    maxBuildings: Number.MAX_SAFE_INTEGER,
    maxUsers: 10,
    maxActiveItems: 5000,
    showAds: false,
    photoAttachments: true,
    advancedExports: true,
  },
};
