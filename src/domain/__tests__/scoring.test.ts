import { describe, expect, it } from '@jest/globals';

import { COIFFEUR_MODES, searchTemplates, TEMPLATES } from '../templates';
import {
  canResume,
  isFinishedByRules,
  jassCounterPoints,
  openCoiffeurModes,
  phasesDone,
  picturesSharedScores,
  picturesSheetScore,
  ranking,
  scoreTable,
  skyjoRoundScores,
  totals,
  wizardScore,
} from '../scoring';
import type { Game, Participant } from '../types';

const p = (id: string): Participant => ({ id, name: id, color: '#000' });

function game(partial: Partial<Game>): Game {
  return {
    id: 'g',
    templateId: 'x',
    createdAt: 0,
    finishedAt: null,
    participants: [p('a'), p('b'), p('c')],
    settings: { winner: 'highest', end: { type: 'manual' } },
    rounds: [],
    ...partial,
  };
}

describe('Skyjo', () => {
  it('verdoppelt die Punkte des Beenders, wenn jemand gleich tief oder tiefer liegt', () => {
    expect(skyjoRoundScores({ a: 7, b: 12, c: -2 }, 'b')).toEqual({ a: 7, b: 24, c: -2 });
    expect(skyjoRoundScores({ a: 7, b: 7 }, 'a')).toEqual({ a: 14, b: 7 });
  });
  it('verdoppelt nicht, wenn der Beender allein am tiefsten liegt', () => {
    expect(skyjoRoundScores({ a: 3, b: 12 }, 'a')).toEqual({ a: 3, b: 12 });
  });
  it('verdoppelt keine negativen oder null Punkte', () => {
    expect(skyjoRoundScores({ a: -1, b: -5 }, 'a')).toEqual({ a: -1, b: -5 });
  });
  it('endet bei 100 Punkten, tiefste Summe gewinnt', () => {
    const g = game({
      participants: [p('a'), p('b')],
      settings: { winner: 'lowest', end: { type: 'target', target: 100 } },
      rounds: [
        { kind: 'skyjo', scores: { a: 40, b: 10 }, finisherId: 'b' },
        { kind: 'skyjo', scores: { a: 30, b: 20 }, finisherId: 'a' },
      ],
    });
    // Runde 2: a beendet mit 30, b hat 20 -> a bekommt 60
    expect(totals(g)).toEqual({ a: 100, b: 30 });
    expect(isFinishedByRules(g)).toBe(true);
    expect(ranking(g)[0].participant.id).toBe('b');
  });
});

describe('Jass Schieber', () => {
  it('rechnet Gegenpunkte und Match', () => {
    expect(jassCounterPoints(98)).toBe(59);
    expect(jassCounterPoints(157)).toBe(0);
    expect(jassCounterPoints(257)).toBe(0);
    expect(jassCounterPoints(0)).toBe(157);
  });
  it('multipliziert Stich, Weis und Stöck mit dem Trumpf-Faktor', () => {
    const g = game({
      participants: [p('a'), p('b')],
      settings: { winner: 'highest', end: { type: 'target', target: 1000 } },
      rounds: [
        { kind: 'jassSchieber', factor: 2, modeName: 'Rosen', stich: { a: 98, b: 59 }, weis: { a: 20, b: 0 }, stoeck: { a: 0, b: 20 } },
      ],
    });
    expect(totals(g)).toEqual({ a: 236, b: 158 });
    expect(isFinishedByRules(g)).toBe(false);
  });
});

describe('Differenzler', () => {
  it('zählt den Abstand zwischen Ansage und erzielten Punkten', () => {
    const g = game({
      participants: [p('a'), p('b')],
      settings: { winner: 'lowest', end: { type: 'rounds', rounds: 2 } },
      rounds: [
        { kind: 'differenzler', ansage: { a: 40, b: 90 }, erzielt: { a: 50, b: 107 } },
        { kind: 'differenzler', ansage: { a: 60, b: 70 }, erzielt: { a: 60, b: 97 } },
      ],
    });
    expect(totals(g)).toEqual({ a: 10, b: 44 });
    expect(isFinishedByRules(g)).toBe(true);
    expect(ranking(g).map((r) => r.participant.id)).toEqual(['a', 'b']);
  });
});

describe('Coiffeur', () => {
  it('multipliziert mit dem Faktor der Spielart und endet, wenn alles gespielt ist', () => {
    const modes = COIFFEUR_MODES.slice(0, 2);
    const g = game({
      participants: [p('a'), p('b')],
      settings: { winner: 'highest', end: { type: 'allModes' }, modes },
      rounds: [
        { kind: 'coiffeur', teamId: 'a', modeName: modes[0].name, points: 100 },
        { kind: 'coiffeur', teamId: 'a', modeName: modes[1].name, points: 60 },
        { kind: 'coiffeur', teamId: 'b', modeName: modes[1].name, points: 80 },
      ],
    });
    expect(scoreTable(g)[1]).toEqual({ a: 60 * modes[1].factor, b: 0 });
    expect(openCoiffeurModes(g, 'b')).toEqual([modes[0].name]);
    expect(isFinishedByRules(g)).toBe(false);
    g.rounds.push({ kind: 'coiffeur', teamId: 'b', modeName: modes[0].name, points: 10 });
    expect(isFinishedByRules(g)).toBe(true);
  });
});

describe('Freie Zählung', () => {
  it('summiert frei und endet nie von selbst', () => {
    const g = game({
      rounds: [
        { kind: 'rounds', scores: { a: 5, b: -3, c: 0 } },
        { kind: 'rounds', scores: { a: 1, b: 10 } },
      ],
    });
    expect(totals(g)).toEqual({ a: 6, b: 7, c: 0 });
    expect(isFinishedByRules(g)).toBe(false);
  });
  it('teilt Ränge bei Gleichstand', () => {
    const g = game({ rounds: [{ kind: 'rounds', scores: { a: 5, b: 5, c: 1 } }] });
    expect(ranking(g).map((r) => r.rank)).toEqual([1, 1, 3]);
  });
});

describe('Suche', () => {
  it('findet Spiele über Name und Suchbegriffe, ohne Gross- und Kleinschreibung', () => {
    // "jass" findet die Jass-Varianten und Spiele, die mit Jasskarten gespielt werden
    expect(searchTemplates('jass').map((t) => t.id)).toEqual(['jass-schieber', 'jass-differenzler', 'jass-coiffeur', 'tschau-sepp', 'gaemsch']);
    expect(searchTemplates('QWIRKLE').map((t) => t.id)).toEqual(['qwirkle']);
    expect(searchTemplates('zahlen').map((t) => t.id)).toEqual(['frei']);
    expect(searchTemplates('').length).toBe(TEMPLATES.length);
    expect(searchTemplates('', 'Legespiel').map((t) => t.id)).toEqual(['qwirkle', 'pictures']);
  });
});

describe('Partie wieder aufnehmen', () => {
  const target = { winner: 'highest' as const, end: { type: 'target' as const, target: 100 } };
  const round = (a: number, b: number) => ({ kind: 'rounds' as const, scores: { a, b, c: 0 } });

  it('lässt Partien mit Punkten immer weiterspielen', () => {
    expect(canResume(game({ settings: target, rounds: [round(120, 0)] }))).toBe(true);
    expect(canResume(game({ rounds: [round(1, 2)] }))).toBe(true);
  });
  it('lässt Partien mit Leben nur weiterspielen, solange zwei im Spiel sind', () => {
    const settings = { winner: 'highest' as const, end: { type: 'lastStanding' as const, lives: 1 } };
    expect(canResume(game({ settings, rounds: [{ kind: 'lives', losers: ['a'] }] }))).toBe(true);
    expect(canResume(game({ settings, rounds: [{ kind: 'lives', losers: ['a', 'b'] }] }))).toBe(false);
  });
});

describe('Wizard', () => {
  it('gibt 20 plus 10 pro Stich für eine getroffene Ansage', () => {
    expect(wizardScore(0, 0)).toBe(20);
    expect(wizardScore(3, 3)).toBe(50);
  });
  it('zieht 10 pro Stich Unterschied ab', () => {
    expect(wizardScore(2, 0)).toBe(-20);
    expect(wizardScore(1, 4)).toBe(-30);
  });
  it('rechnet Runden und endet nach der Rundenzahl', () => {
    const g = game({
      settings: { winner: 'highest', end: { type: 'rounds', rounds: 2 } },
      rounds: [
        { kind: 'wizard', ansage: { a: 1, b: 0, c: 0 }, stiche: { a: 1, b: 0, c: 0 } },
        { kind: 'wizard', ansage: { a: 1, b: 1, c: 0 }, stiche: { a: 0, b: 1, c: 1 } },
      ],
    });
    expect(totals(g)).toEqual({ a: 20, b: 50, c: 10 });
    expect(isFinishedByRules(g)).toBe(true);
    expect(ranking(g)[0].participant.id).toBe('b');
  });
});

describe('Phase 10', () => {
  const settings = { winner: 'lowest' as const, end: { type: 'phases' as const, phases: 10 } };
  it('zählt geschaffte Phasen und rangiert nach Phasen vor Punkten', () => {
    const g = game({
      settings,
      rounds: [
        { kind: 'phase10', scores: { a: 0, b: 40, c: 5 }, done: ['a', 'c'] },
        { kind: 'phase10', scores: { a: 30, b: 0, c: 10 }, done: ['b', 'c'] },
      ],
    });
    expect(phasesDone(g)).toEqual({ a: 1, b: 1, c: 2 });
    const r = ranking(g);
    expect(r.map((e) => e.participant.id)).toEqual(['c', 'a', 'b']);
    expect(r.map((e) => e.phases)).toEqual([2, 1, 1]);
    expect(isFinishedByRules(g)).toBe(false);
  });
  it('endet, sobald jemand die letzte Phase schafft', () => {
    const rounds = Array.from({ length: 10 }, () => ({ kind: 'phase10' as const, scores: { a: 0, b: 5, c: 5 }, done: ['a'] }));
    const g = game({ settings, rounds });
    expect(isFinishedByRules(g)).toBe(true);
    expect(ranking(g)[0].participant.id).toBe('a');
  });
});

describe('Pictures', () => {
  it('gibt bei einem Handy für alle dem Tippenden und dem Bauenden je einen Punkt', () => {
    const actual = { a: 'A1', b: 'B2', c: 'C3' };
    const guesses = {
      a: { b: 'B2', c: 'D4' }, // a errät b
      b: { a: 'A1', c: 'C3' }, // b errät a und c
      c: { a: 'A2', b: 'B2' }, // c errät b
    };
    expect(picturesSharedScores(guesses, actual, ['a', 'b', 'c'])).toEqual({ a: 2, b: 4, c: 2 });
  });
  it('zählt fehlende Tipps als falsch', () => {
    expect(picturesSharedScores({ a: {} }, { a: 'A1', b: 'B1' }, ['a', 'b'])).toEqual({ a: 0, b: 0 });
  });
  it('rechnet das eigene Blatt aus Treffern und erratenem eigenem Foto', () => {
    expect(picturesSheetScore({ o1: 'B3', o2: 'A1', o3: 'D2' }, { o1: 'B3', o2: 'C4', o3: 'D2' }, 2)).toBe(4);
  });
  it('wertet beim eigenen Blatt nur den Besitzer', () => {
    const g = game({
      participants: [p('ich')],
      settings: { winner: 'highest', end: { type: 'rounds', rounds: 5 }, picturesMode: 'sheet', opponents: [p('o1'), p('o2')] },
      rounds: [{ kind: 'picturesSheet', guesses: { o1: 'A1', o2: 'B2' }, actual: { o1: 'A1', o2: 'B3' }, guessedMine: 1 }],
    });
    expect(totals(g)).toEqual({ ich: 2 });
  });
});
