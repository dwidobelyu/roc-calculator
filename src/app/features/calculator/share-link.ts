import { PlayerBuild, emptyBuild } from '../../core/models/build.models';
import { completeBuild } from '../../core/services/build-storage.service';
import { ActionState, EMPTY_ACTION } from './action-picker';
import { EMPTY_MONSTER, MonsterTargetState } from './monster-target';

/** Everything a share link sets. Only the opponent in use travels: the other one is null. */
export interface SharedFight {
  scenario: string;
  attackWith: string;
  you: PlayerBuild;
  player: PlayerBuild | null;
  monster: MonsterTargetState | null;
  action: ActionState;
}

/** Longest text a link may carry; two full builds take about 6,000 characters. */
const MAX_LENGTH = 100_000;

type Fields = Record<string, unknown>;
const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `raw` over `base`; a field of another type keeps the base value, because anyone can write a link. */
function fill<T extends object>(base: T, raw: unknown): T {
  const from = isFields(raw) ? raw : {};
  return Object.fromEntries(Object.entries(base).map(([key, d]) => {
    const v = from[key];
    if (d === null) return [key, typeof v === 'number' ? v : null];
    if (Array.isArray(d)) return [key, Array.isArray(v) ? v : d];
    if (isFields(d)) return [key, Object.keys(d).length ? fill(d, v) : isFields(v) ? v : d];
    return [key, typeof v === typeof d ? v : d];
  })) as T;
}

const fillBuild = (raw: unknown): PlayerBuild => completeBuild(fill(emptyBuild(), raw));

/** The fight as URL-safe text: JSON, deflated, base64url. Not encrypted: whoever has the link can read it. */
export async function encodeFight(fight: SharedFight): Promise<string> {
  const packed = new Response(JSON.stringify(fight)).body!.pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The fight in a link; null when the text is cut off or is not a share link. */
export async function decodeFight(text: string): Promise<SharedFight | null> {
  if (text.length > MAX_LENGTH) return null;
  let raw: unknown;
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    raw = await new Response(new Response(bytes).body!.pipeThrough(new DecompressionStream('deflate-raw'))).json();
  } catch {
    return null;
  }
  if (!isFields(raw) || !isFields(raw['you'])) return null;
  const { monster, action } = raw;
  const segment = isFields(action) && typeof action['segment'] === 'number' ? action['segment'] : 'all';
  const scaling = isFields(monster) && isFields(monster['scaling']) ? (monster['scaling'] as unknown as MonsterTargetState['scaling']) : null;
  return {
    scenario: String(raw['scenario']),
    attackWith: String(raw['attackWith']),
    you: fillBuild(raw['you']),
    player: isFields(raw['player']) ? fillBuild(raw['player']) : null,
    monster: isFields(monster) ? { ...fill(EMPTY_MONSTER, monster), scaling } : null,
    action: { ...fill(EMPTY_ACTION, action), segment },
  };
}
