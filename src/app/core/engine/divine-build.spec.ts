import { AttrNames } from '../services/attr-names';
import { DivineBuild, buildAttrs, buildLines } from './divine-build';

// Fire Ravage Whip, "Build: Fire" as the game tooltip shows it (divine-legendary.json, FatherID 15356500)
const fire: DivineBuild = {
  fatherId: 15356500, name: 'Fire Whip', prefix: 'Fire', scripted: 3,
  attrs: [{ attr: 174, value: 1900 }],
  refineAttrs: [{ refine: 6, attr: 28, value: 1800 }],
  text: [null, 'When casting Hip Shaker, additionally triggers Flame Rhapsody', 'Refine +6: PATK + 18%'],
};

describe('divine build', () => {
  it('adds refine bonuses only once the item reaches that refine', () => {
    expect(buildAttrs(fire, 5)).toEqual([{ attr: 174, value: 1900 }]);
    expect(buildAttrs(fire, 6)).toEqual([{ attr: 174, value: 1900 }, { attr: 28, value: 1800 }]);
  });

  it('fills "Nil" lines with the formatted attr, like the game', () => {
    const names = { of: () => 'Fire Skill DMG', format: () => '+19%' } as unknown as AttrNames;
    expect(buildLines(fire, names)).toEqual([
      'Fire Skill DMG +19%', 'When casting Hip Shaker, additionally triggers Flame Rhapsody', 'Refine +6: PATK + 18%',
    ]);
    expect(buildLines({ ...fire, text: undefined }, names)).toEqual(['Fire Skill DMG +19%']);
  });
});
