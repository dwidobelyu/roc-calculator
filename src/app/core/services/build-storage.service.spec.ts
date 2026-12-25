import { TestBed } from '@angular/core/testing';
import { emptyBuild } from '../models/build.models';
import { BuildStorageService } from './build-storage.service';

describe('build file import', () => {
  beforeEach(() => localStorage.clear());

  it('saves an exported build and fills fields it lacks', () => {
    const storage = TestBed.inject(BuildStorageService);
    const { pets: _, ...old } = { ...emptyBuild(), name: 'Gypsy' };
    const b = storage.import(JSON.stringify(old));
    expect(b?.name).toBe('Gypsy');
    expect(b?.pets).toEqual(emptyBuild().pets);
    expect(storage.builds().map((x) => x.name)).toEqual(['Gypsy']);
  });

  it('rejects text that is not a build', () => {
    const storage = TestBed.inject(BuildStorageService);
    expect(storage.import('not json')).toBeNull();
    expect(storage.import('{"name":"x"}')).toBeNull();
    expect(storage.builds()).toEqual([]);
  });
});
