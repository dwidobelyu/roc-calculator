import { Injectable, signal } from '@angular/core';
import { PlayerBuild, emptyBuild } from '../models/build.models';

const KEY = 'roc-calculator.builds';

/** A stored build with the fields and equipment slots added after it was made filled in. */
export function completeBuild(saved: PlayerBuild): PlayerBuild {
  const base = emptyBuild();
  // builds saved before pet slots had one active pet: it becomes deployed slot 1
  const old = (saved as { pet?: PlayerBuild['pets']['deployed'][number] }).pet ?? null;
  const pets = saved.pets ?? { ...base.pets, deployed: [old, ...base.pets.deployed.slice(1)] };
  return { ...base, ...saved, pets, equipment: base.equipment.map((slot, i) => saved.equipment?.[i] ?? slot) };
}

/** Named builds saved in this browser only (localStorage). Never required for the calculator to work. */
@Injectable({ providedIn: 'root' })
export class BuildStorageService {
  readonly builds = signal<PlayerBuild[]>(this.read());

  save(build: PlayerBuild): void {
    const rest = this.builds().filter((b) => b.name !== build.name);
    this.write([...rest, structuredClone(build)].sort((a, b) => a.name.localeCompare(b.name)));
  }

  remove(name: string): void {
    this.write(this.builds().filter((b) => b.name !== name));
  }

  get(name: string): PlayerBuild | undefined {
    const b = this.builds().find((x) => x.name === name);
    return b && completeBuild(structuredClone(b));
  }

  /** A build file (as written by Export) saved under its own name; null when the text is not a build. */
  import(text: string): PlayerBuild | null {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return null;
    }
    const b = parsed as PlayerBuild | null;
    if (typeof b?.name !== 'string' || !b.name.trim() || !Array.isArray(b.equipment) || typeof b.stats !== 'object') return null;
    this.save(b);
    return this.get(b.name) ?? null;
  }

  private read(): PlayerBuild[] {
    try {
      const raw = localStorage.getItem(KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as PlayerBuild[]).filter((b) => typeof b?.name === 'string') : [];
    } catch {
      return [];
    }
  }

  private write(list: PlayerBuild[]): void {
    this.builds.set(list);
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {
      // storage blocked or full: keep the in-memory list for this session
    }
  }
}
