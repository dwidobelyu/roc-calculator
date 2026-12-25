import { TableSourceKind } from './table-source';

/** Sticker bars (StickersColumnTable): each bar opened by its achievement level grants its bonus. */
export class StickerKind extends TableSourceKind {
  readonly key = 'sticker';
  readonly label = 'Sticker Bars';
  readonly hint = 'Add each sticker bar that is open (Character, title, View Stickers); a bar opens at its achievement level.';
  protected readonly file = 'stickers.json';
}
