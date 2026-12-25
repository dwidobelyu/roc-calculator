import { TableSourceKind } from './table-source';

/** Emperium Blessing (GuildCrystalLevelTable): the blessed crystal grants its bonus at the crystal's level. */
export class GuildCrystalKind extends TableSourceKind {
  readonly key = 'guildCrystal';
  readonly label = 'Emperium Blessing';
  readonly hint = 'Add each crystal whose blessing is active and set the crystal level (Guild, Emperium Crystal).';
  protected readonly file = 'guild-crystals.json';
}
