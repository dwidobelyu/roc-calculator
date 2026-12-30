import { emptyBuild } from '../../core/models/build.models';
import { EMPTY_ACTION } from './action-picker';
import { SharedFight, decodeFight, encodeFight } from './share-link';

const fight: SharedFight = {
  scenario: 'you-player',
  attackWith: 'build',
  you: { ...emptyBuild('Gypsy ★'), jobId: 6001, sources: { buff: [{ optionId: '400110', amount: 1 }] } },
  player: { ...emptyBuild('Knight'), ammoId: 7 },
  monster: null,
  action: { ...EMPTY_ACTION, skillId: 5001, level: 5, segment: 1, targetHp: 900, state: { stacks: 3 } },
};

describe('share link', () => {
  it('brings back both builds, the skill and its settings', async () => {
    const text = await encodeFight(fight);
    expect(text).toMatch(/^[\w-]+$/);
    expect(await decodeFight(text)).toEqual(fight);
  });

  it('brings back a monster with its debuffs and scaling', async () => {
    const monster = { monsterId: 1000, sources: { debuff: [{ optionId: '1', amount: 1 }] }, extraAttrs: [], scaling: null };
    const shared = { ...fight, scenario: 'you-monster', player: null, monster };
    expect(await decodeFight(await encodeFight(shared))).toEqual(shared);
  });

  it('rejects a cut-off link and text that is not a link', async () => {
    const text = await encodeFight(fight);
    expect(await decodeFight(text.slice(0, -20))).toBeNull();
    expect(await decodeFight('not a link')).toBeNull();
    expect(await decodeFight(await encodeFight({} as SharedFight))).toBeNull();
  });

  it('replaces fields of the wrong type with the defaults', async () => {
    const bad = { ...fight, you: { name: 5, stats: 'x', equipment: null, baseLevel: 80 }, action: { level: 'x' } };
    const got = await decodeFight(await encodeFight(bad as unknown as SharedFight));
    expect(got?.you).toEqual({ ...emptyBuild(), baseLevel: 80 });
    expect(got?.action).toEqual(EMPTY_ACTION);
  });
});
