import { JobBonusData, jobBonusAttrs, jobLevelOffset } from './job-bonus';

const rows = [
  { jobLevel: 15, attrs: [{ attr: 20, value: 1 }, { attr: 22, value: 1 }] },
  { jobLevel: 20, attrs: [{ attr: 20, value: 1 }, { attr: 22, value: 2 }, { attr: 14, value: 1 }] },
];
const data: JobBonusData = {
  jobChangeLevel: [10, 50, 90, 130, 170],
  maxJobLevel: { 1000: 10, 2000: 50, 2101: 90, 7212: 130 },
  bonus: { 2000: rows, 2101: rows },
};

describe('jobLevelOffset', () => {
  it('is the job-change level below the job max, so Gypsy Job Lv 40 in game is 130', () => {
    expect(jobLevelOffset(data, 7212)).toBe(90);
    expect(jobLevelOffset(data, 2101)).toBe(50);
    expect(jobLevelOffset(data, 1000)).toBe(0);
    expect(jobLevelOffset(data, 2000)).toBe(10);
  });
});

describe('jobBonusAttrs', () => {
  it('returns the running total of the last award reached', () => {
    expect(jobBonusAttrs(data, 2000, 19)).toEqual([{ attr: 20, value: 1 }, { attr: 22, value: 1 }]);
    expect(jobBonusAttrs(data, 2000, 50)).toHaveLength(3);
  });

  it('is empty below the first award or for a job without awards', () => {
    expect(jobBonusAttrs(data, 2000, 14)).toEqual([]);
    expect(jobBonusAttrs(data, 1000, 10)).toEqual([]);
  });

  it('counts a level below the job\'s range as its first level (a new build stores 1)', () => {
    expect(jobBonusAttrs(data, 2101, 1)).toEqual(jobBonusAttrs(data, 2101, 51));
    expect(jobBonusAttrs(data, 2101, 1)).toHaveLength(3);
  });
});
