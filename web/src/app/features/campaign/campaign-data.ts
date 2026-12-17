import type { CampaignAct, CampaignCheckpoint } from '../../tracker-models';

/**
 * Scope: deliberately partial, verified 1.0 launch-era sample, not a complete route.
 * Version attribution: Path of Exile 2 1.0, released 11 December 2026.
 * Checked against GGG's full-release announcement and zone/reward tables from
 * PathofExile.gg's Acts 1, 2, 4, 5 walkthroughs. Act 6 source explicitly says
 * its route/rewards remain unpublished; it is represented as an extension placeholder.
 * Sources: https://www.pathofexile.com/forum/view-thread/3999366
 * https://pathofexile.gg/path-of-exile-2-act-1-walkthrough/
 * https://pathofexile.gg/path-of-exile-2-act-2-walkthrough/
 * https://pathofexile.gg/path-of-exile-2-act-4-walkthrough/
 * https://pathofexile.gg/path-of-exile-2-act-5-walkthrough/
 * https://pathofexile.gg/path-of-exile-2-act-6-walkthrough/
 */
const checkpoint = (
  id: string,
  label: string,
  kind: CampaignCheckpoint['kind'],
  extras: Pick<CampaignCheckpoint, 'zone' | 'reward' | 'optional'> = {},
): CampaignCheckpoint => ({ id, label, kind, ...extras });

export const CAMPAIGN_DATA_PARTIAL = true;
export const CAMPAIGN_DATA_VERSION = 'Path of Exile 2 1.0 · 11 Dec 2026';

export const CAMPAIGN_ACTS: CampaignAct[] = [
  {
    id: 'act-1', label: 'Act 1 · Ogham', summary: 'Clearfell to Ogham Manor · sample checkpoints',
    checkpoints: [
      checkpoint('a1-riverbank', 'The Riverbank · defeat The Bloated Miller', 'zone', { zone: 'The Riverbank' }),
      checkpoint('a1-clearfell', 'Clearfell · defeat Beira of the Rotten Pack', 'boss', { zone: 'Clearfell', reward: '+10% Cold Resistance' }),
      checkpoint('a1-mud-burrow', 'Mud Burrow · defeat The Devourer', 'boss', { zone: 'Mud Burrow', optional: true }),
      checkpoint('a1-crowbell', 'Hunting Grounds · defeat The Crowbell', 'passive-reward', { zone: 'Hunting Grounds', reward: '+2 Weapon Set Passive Skill Points' }),
      checkpoint('a1-geonor', 'Ogham Manor · defeat Count Geonor', 'boss', { zone: 'Ogham Manor' }),
    ],
  },
  {
    id: 'act-2', label: 'Act 2 · Vastiri', summary: 'Desert and Ardura Caravan · sample checkpoints',
    checkpoints: [
      checkpoint('a2-outskirts', 'Vastiri Outskirts · defeat Rathbreaker', 'zone', { zone: 'Vastiri Outskirts' }),
      checkpoint('a2-balbala', 'Traitor’s Passage · defeat Balbala', 'boss', { zone: 'Traitor’s Passage', reward: 'Balbala’s Barya · first Ascendancy key' }),
      checkpoint('a2-kabala', 'Keth · defeat Kabala, Constrictor Queen', 'passive-reward', { zone: 'Keth', reward: '+2 Weapon Set Passive Skill Points' }),
      checkpoint('a2-jamanra', 'The Halani Gates · defeat Jamanra', 'boss', { zone: 'The Halani Gates' }),
    ],
  },
  {
    id: 'act-3', label: 'Act 3 · Vaal Jungle', summary: 'Partial outline; verify route and rewards before expanding.',
    checkpoints: [
      checkpoint('a3-checkpoint', 'Add verified zone, quest, boss, and permanent reward checkpoints', 'milestone'),
    ],
  },
  {
    id: 'act-4', label: 'Act 4 · Ngamakanui', summary: 'Kingsmarch and the Karui islands · sample checkpoints',
    checkpoints: [
      checkpoint('a4-kingsmarch', 'Kingsmarch · obtain the Boat Charter', 'quest', { zone: 'Kingsmarch' }),
      checkpoint('a4-omniphobia', 'Journey’s End · defeat Captain Hartlin and Omniphobia', 'passive-reward', { zone: 'Kedge Bay', reward: '+2 Weapon Set Passive Skill Points' }),
      checkpoint('a4-prisoner', 'Solitary Confinement · defeat The Prisoner', 'boss', { zone: 'Abandoned Prison' }),
      checkpoint('a4-tavakai', 'Heart of the Tribe · defeat Tavakai', 'boss', { zone: 'Ngakanu' }),
    ],
  },
  {
    id: 'act-5', label: 'Act 5 · Oriath', summary: 'Oriath return · selected permanent reward checkpoints',
    checkpoints: [
      checkpoint('a5-cisterns', 'The Cisterns · claim the Mysterious Vial', 'quest', { zone: 'The Cisterns', reward: '+5% Maximum Life' }),
      checkpoint('a5-grand-arena', 'The Grand Arena · defeat Thrax', 'passive-reward', { zone: 'The Grand Arena', reward: '+2 Weapon Set Passive Skill Points', optional: true }),
      checkpoint('a5-blighted-crypt', 'Blighted Crypt · defeat the Heart of the Blight', 'passive-reward', { zone: 'Blighted Crypt', reward: '+40 Spirit', optional: true }),
    ],
  },
  {
    id: 'act-6', label: 'Act 6 · Final chapter', summary: 'Act exists in 1.0; zone route and rewards not verified here.',
    checkpoints: [
      checkpoint('a6-placeholder', 'Act 6 content not yet verified · extend from current 1.0 sources', 'milestone'),
    ],
  },
];
