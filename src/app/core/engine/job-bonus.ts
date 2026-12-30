import { StatBonus } from '../models/master-data.models';

/** job-bonus.json: JobAwardTable stats by absolute job level, cumulative along the job line. */
export interface JobBonusData {
  jobChangeLevel: number[];
  maxJobLevel: Record<string, number>;
  /** jobId -> rows sorted by jobLevel; attrs are running totals. */
  bonus: Record<string, { jobLevel: number; attrs: StatBonus[] }[]>;
}

/**
 * Absolute job level where a job's own levels start: the game shows job level minus this (Gypsy, max 130, shows
 * Job Lv 1 to 40 on top of 90). It is the job-change level just below the job's max.
 */
export function jobLevelOffset(data: JobBonusData, jobId: number): number {
  const max = data.maxJobLevel[jobId] ?? 0;
  return data.jobChangeLevel.filter((l) => l < max).at(-1) ?? 0;
}

/**
 * Job-level bonus stats of a job at a job level (the last row reached). A level below the job's own range (a new
 * build stores 1) counts as the job's first level: the job is only reached after the levels before it.
 */
export function jobBonusAttrs(data: JobBonusData, jobId: number, jobLevel: number): StatBonus[] {
  jobLevel = Math.max(jobLevel, jobLevelOffset(data, jobId) + 1);
  let attrs: StatBonus[] = [];
  for (const row of data.bonus[jobId] ?? []) {
    if (row.jobLevel > jobLevel) break;
    attrs = row.attrs;
  }
  return attrs;
}
