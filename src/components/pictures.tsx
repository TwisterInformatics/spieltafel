import { Fragment, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar, Button, Card, Hint, Label, Screen, useUi } from '@/components/ui';
import { useScaledStyles } from '@/constants/layout';
import { Colors } from '@/constants/theme';
import { PICTURES_COLS, PICTURES_ROWS, picturesSharedScores, picturesSheetScore, totals } from '@/domain/scoring';
import { picturesNote } from '@/domain/templates';
import type { Game, Participant, RoundData } from '@/domain/types';

type Coords = Record<string, string>;

/** Feld, das zeigt, welches Foto gewählt ist. Antippen klappt das Raster darunter auf. */
function CoordButton({ value, open, onPress, label }: { value?: string; open: boolean; onPress: () => void; label: string }) {
  const s = useScaledStyles(sBase);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? 'noch leer'}`}
      style={[s.coord, open && s.coordOpen, value ? s.coordSet : null]}>
      <Text style={[s.coordText, value ? s.coordTextSet : null]}>{value ?? '–'}</Text>
    </Pressable>
  );
}

/** 4×4-Raster wie die ausgelegten Fotos. Nochmals auf das gewählte Feld tippen leert es. */
function CoordGrid({ value, onPick }: { value?: string; onPick: (v: string | undefined) => void }) {
  const s = useScaledStyles(sBase);
  return (
    <View style={s.grid}>
      {PICTURES_ROWS.map((r) => (
        <View key={r} style={s.gridRow}>
          {PICTURES_COLS.map((c) => {
            const v = r + c;
            const active = v === value;
            return (
              <Pressable
                key={v}
                onPress={() => onPick(active ? undefined : v)}
                style={[s.gridCell, active && s.gridCellActive]}
                accessibilityRole="button">
                <Text style={[s.gridText, active && s.gridTextActive]}>{v}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Eine Zeile mit Name und einem oder zwei Feldern; das offene Raster erscheint darunter in voller Breite. */
function useCoordPicker() {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const toggle = (key: string) => setOpenKey((k) => (k === key ? null : key));
  return { openKey, toggle, close: () => setOpenKey(null) };
}

function Mark({ guess, actual }: { guess?: string; actual?: string }) {
  const s = useScaledStyles(sBase);
  if (!actual) return <Text style={s.mark} />;
  const ok = !!guess && guess === actual;
  return <Text style={[s.mark, { color: ok ? Colors.primary : Colors.danger }]}>{ok ? '✓' : '✗'}</Text>;
}

export function PicturesRound({ game, saving, onSave }: { game: Game; saving: boolean; onSave: (d: RoundData) => void }) {
  return game.settings.picturesMode === 'sheet' ? (
    <SheetRound game={game} saving={saving} onSave={onSave} />
  ) : (
    <SharedRound game={game} saving={saving} onSave={onSave} />
  );
}

/** Ein Handy für alle: reihum geheim tippen, dann gemeinsam auflösen. */
function SharedRound({ game, saving, onSave }: { game: Game; saving: boolean; onSave: (d: RoundData) => void }) {
  const ui = useUi();
  const s = useScaledStyles(sBase);
  const ps = game.participants;
  const [step, setStep] = useState<{ type: 'cover' | 'tips'; idx: number } | { type: 'reveal' }>({ type: 'cover', idx: 0 });
  const [guesses, setGuesses] = useState<Record<string, Coords>>({});
  const [actual, setActual] = useState<Coords>({});
  const picker = useCoordPicker();

  if (step.type === 'cover') {
    const p = ps[step.idx];
    return (
      <Screen footer={<Button title={`Ich bin ${p.name}`} onPress={() => setStep({ type: 'tips', idx: step.idx })} />}>
        {step.idx === 0 ? <Hint>{picturesNote('shared')}</Hint> : null}
        <View style={s.cover}>
          <Avatar name={p.name} color={p.color} size={72} />
          <Text style={s.coverTitle}>{`Handy an ${p.name} geben`}</Text>
          <Text style={ui.meta}>{`Nur ${p.name} schaut jetzt hin.`}</Text>
        </View>
      </Screen>
    );
  }

  if (step.type === 'tips') {
    const me = ps[step.idx];
    const last = step.idx === ps.length - 1;
    const mine = guesses[me.id] ?? {};
    const setGuess = (b: string, v: string | undefined) => {
      setGuesses((prev) => ({
        ...prev,
        [me.id]: { ...(prev[me.id] ?? {}), ...{ [b]: v as string } },
      }));
      picker.close();
    };
    const next = () => {
      picker.close();
      setStep(last ? { type: 'reveal' } : { type: 'cover', idx: step.idx + 1 });
    };
    return (
      <Screen footer={<Button title={last ? 'Fertig – zur Auflösung' : `Fertig – weiter an ${ps[step.idx + 1].name}`} onPress={next} />}>
        <Label>{`Tipps von ${me.name}`}</Label>
        {ps
          .filter((b) => b.id !== me.id)
          .map((b) => {
            const key = `t-${b.id}`;
            return (
              <Card key={b.id} style={s.rowCard}>
                <View style={ui.row}>
                  <Avatar name={b.name} color={b.color} size={32} />
                  <Text style={[ui.cardTitle, { flex: 1 }]}>{`Foto von ${b.name}`}</Text>
                  <CoordButton
                    label={`Tipp für ${b.name}`}
                    value={mine[b.id]}
                    open={picker.openKey === key}
                    onPress={() => picker.toggle(key)}
                  />
                </View>
                {picker.openKey === key ? <CoordGrid value={mine[b.id]} onPick={(v) => setGuess(b.id, v)} /> : null}
              </Card>
            );
          })}
        <Text style={ui.meta}>Leere Felder zählen als falsch.</Text>
      </Screen>
    );
  }

  // Auflösung: jeder zeigt sein Koordinatenkärtchen.
  const ids = ps.map((p) => p.id);
  const complete = ids.every((id) => actual[id]);
  const cleanGuesses = Object.fromEntries(
    Object.entries(guesses).map(([g, m]) => [g, Object.fromEntries(Object.entries(m).filter(([, v]) => !!v))]),
  );
  const scores = picturesSharedScores(cleanGuesses, actual, ids);
  return (
    <Screen
      footer={
        <Button
          title="Runde speichern"
          disabled={!complete || saving}
          onPress={() => onSave({ kind: 'picturesShared', guesses: cleanGuesses, actual })}
        />
      }>
      <Label>Auflösung: Welches Foto hat jeder gebaut?</Label>
      {ps.map((p) => {
        const key = `a-${p.id}`;
        const hits = ids.filter((g) => g !== p.id && actual[p.id] && cleanGuesses[g]?.[p.id] === actual[p.id]).length;
        return (
          <Card key={p.id} style={s.rowCard}>
            <View style={ui.row}>
              <Avatar name={p.name} color={p.color} size={32} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={ui.cardTitle}>{p.name}</Text>
                {actual[p.id] ? <Text style={ui.meta}>{`${hits} von ${ps.length - 1} haben es erraten`}</Text> : null}
              </View>
              <CoordButton
                label={`Foto von ${p.name}`}
                value={actual[p.id]}
                open={picker.openKey === key}
                onPress={() => picker.toggle(key)}
              />
            </View>
            {picker.openKey === key ? (
              <CoordGrid
                value={actual[p.id]}
                onPick={(v) => {
                  setActual((prev) => {
                    const nextA = { ...prev };
                    if (v) nextA[p.id] = v;
                    else delete nextA[p.id];
                    return nextA;
                  });
                  picker.close();
                }}
              />
            ) : null}
          </Card>
        );
      })}
      {complete ? <Hint>{`Diese Runde: ${ps.map((p) => `${p.name} ${scores[p.id]}`).join(' · ')}`}</Hint> : null}
    </Screen>
  );
}

/** Persönliches Punkteblatt wie auf Papier: Tipp, Auflösung, und wie viele das eigene Foto erraten haben. */
function SheetRound({ game, saving, onSave }: { game: Game; saving: boolean; onSave: (d: RoundData) => void }) {
  const ui = useUi();
  const s = useScaledStyles(sBase);
  const others = game.settings.opponents ?? [];
  const [guesses, setGuesses] = useState<Coords>({});
  const [actual, setActual] = useState<Coords>({});
  const [guessedMine, setGuessedMine] = useState(0);
  const picker = useCoordPicker();

  const pick = (setter: typeof setGuesses, id: string) => (v: string | undefined) => {
    setter((prev) => {
      const next = { ...prev };
      if (v) next[id] = v;
      else delete next[id];
      return next;
    });
    picker.close();
  };

  const complete = others.every((o) => actual[o.id]);
  const correct = others.filter((o) => actual[o.id] && guesses[o.id] === actual[o.id]).length;
  const points = picturesSheetScore(guesses, actual, guessedMine);

  return (
    <Screen
      footer={
        <Button
          title="Runde speichern"
          disabled={!complete || saving}
          onPress={() => onSave({ kind: 'picturesSheet', guesses, actual, guessedMine })}
        />
      }>
      <Hint>{picturesNote('sheet')}</Hint>
      <View style={[ui.row, s.sheetHead]}>
        <Text style={[ui.meta, { flex: 1 }]}>Mitspieler</Text>
        <Text style={[ui.meta, s.headCell]}>Mein Tipp</Text>
        <Text style={[ui.meta, s.headCell]}>Es war</Text>
        <Text style={s.mark} />
      </View>
      {others.map((o) => {
        const kg = `g-${o.id}`;
        const ka = `a-${o.id}`;
        return (
          <Card key={o.id} style={s.rowCard}>
            <View style={ui.row}>
              <Avatar name={o.name} color={o.color} size={32} />
              <Text style={[ui.cardTitle, { flex: 1 }]} numberOfLines={1}>
                {o.name}
              </Text>
              <CoordButton
                label={`Mein Tipp für ${o.name}`}
                value={guesses[o.id]}
                open={picker.openKey === kg}
                onPress={() => picker.toggle(kg)}
              />
              <CoordButton
                label={`Foto von ${o.name}`}
                value={actual[o.id]}
                open={picker.openKey === ka}
                onPress={() => picker.toggle(ka)}
              />
              <Mark guess={guesses[o.id]} actual={actual[o.id]} />
            </View>
            {picker.openKey === kg ? <CoordGrid value={guesses[o.id]} onPick={pick(setGuesses, o.id)} /> : null}
            {picker.openKey === ka ? <CoordGrid value={actual[o.id]} onPick={pick(setActual, o.id)} /> : null}
          </Card>
        );
      })}
      <Card style={{ justifyContent: 'space-between' }}>
        <Text style={[ui.cardTitle, { flex: 1 }]}>Wie viele haben dein Foto erraten?</Text>
        <View style={ui.row}>
          <Pressable
            style={[s.step, { backgroundColor: Colors.surfaceMuted }]}
            onPress={() => setGuessedMine(Math.max(0, guessedMine - 1))}
            accessibilityLabel="Einer weniger">
            <Text style={[s.stepText, { color: Colors.primary }]}>−</Text>
          </Pressable>
          <Text style={s.count}>{guessedMine}</Text>
          <Pressable
            style={[s.step, { backgroundColor: Colors.primary }]}
            onPress={() => setGuessedMine(Math.min(others.length, guessedMine + 1))}
            accessibilityLabel="Einer mehr">
            <Text style={[s.stepText, { color: '#fff' }]}>+</Text>
          </Pressable>
        </View>
      </Card>
      <Hint>{`Diese Runde: ${correct} richtig getippt + ${guessedMine} haben dein Foto erraten = ${points} ${points === 1 ? 'Punkt' : 'Punkte'}`}</Hint>
    </Screen>
  );
}

/** Spielstand des Punkteblatts, aufgebaut wie das Papier: eine Zeile pro Runde, Σ unten. */
export function PicturesSheetTable({ game }: { game: Game }) {
  const s = useScaledStyles(sBase);
  const others: Participant[] = game.settings.opponents ?? [];
  const me = game.participants[0];
  const total = me ? totals(game)[me.id] : 0;
  const rounds = game.rounds.filter((r) => r.kind === 'picturesSheet');
  // Bis 3 Mitspieler passt das Blatt in die Breite, darüber wird seitlich gescrollt.
  const many = others.length > 3;
  const cell = (key: string, content: string, style?: object, first?: boolean) => (
    <Text
      key={key}
      style={[s.cell, many ? { width: first ? 58 : 78 } : first ? { width: 52 } : { flex: 1 }, style]}
      numberOfLines={1}
      adjustsFontSizeToFit>
      {content}
    </Text>
  );
  const table = (
    <View style={[s.table, { flexGrow: 1 }]}>
      <View style={[s.tr, s.head]}>
        {cell('h', 'Runde', [s.first, s.headText], true)}
        {others.map((o) => cell(o.id, o.name, s.headText))}
        {cell('m', 'Erraten', s.headText)}
        {cell('p', 'Punkte', s.headText)}
      </View>
      {rounds.map((r, i) => {
        if (r.kind !== 'picturesSheet') return null;
        return (
          <View key={i} style={s.tr}>
            {cell('l', String(i + 1), s.first, true)}
            {others.map((o) => {
              const g = r.guesses[o.id];
              const a = r.actual[o.id];
              const ok = !!g && g === a;
              return (
                <Fragment key={o.id}>
                  {cell(o.id, ok ? `${g} ✓` : `${g ?? '–'} ✗ ${a ?? ''}`.trim(), { color: ok ? Colors.primary : Colors.danger })}
                </Fragment>
              );
            })}
            {cell('m', String(r.guessedMine))}
            {cell('p', String(picturesSheetScore(r.guesses, r.actual, r.guessedMine)), s.bold)}
          </View>
        );
      })}
      <View style={[s.tr, s.total]}>
        {cell('t', 'Σ', [s.first, s.totalText], true)}
        {others.map((o) => cell(o.id, ''))}
        {cell('m', '')}
        {cell('p', String(total), s.totalText)}
      </View>
    </View>
  );
  return many ? (
    <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
      {table}
    </ScrollView>
  ) : (
    table
  );
}

const sBase = StyleSheet.create({
  rowCard: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  coord: {
    width: 64,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  coordOpen: { borderColor: Colors.primary },
  coordSet: { backgroundColor: '#e3efe8' },
  coordText: { fontSize: 18, fontWeight: '700', color: Colors.muted },
  coordTextSet: { color: Colors.ink },
  grid: { gap: 6 },
  gridRow: { flexDirection: 'row', gap: 6 },
  gridCell: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridCellActive: { backgroundColor: Colors.primary },
  gridText: { fontSize: 16, fontWeight: '700', color: Colors.ink },
  gridTextActive: { color: '#fff' },
  mark: { width: 22, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  sheetHead: { paddingHorizontal: 16 },
  headCell: { width: 64, textAlign: 'center' },
  cover: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  coverTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.ink,
    textAlign: 'center',
  },
  step: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 20, fontWeight: '700' },
  count: {
    minWidth: 32,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '800',
    color: Colors.ink,
  },
  table: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    overflow: 'hidden',
  },
  tr: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#f0ede5',
    paddingHorizontal: 8,
  },
  head: { backgroundColor: '#faf8f3', borderTopWidth: 0 },
  total: { backgroundColor: '#eef5f0' },
  cell: {
    paddingVertical: 10,
    paddingHorizontal: 4,
    textAlign: 'center',
    fontSize: 15,
    color: Colors.ink,
  },
  first: { textAlign: 'left', color: Colors.muted },
  headText: { fontSize: 12, fontWeight: '700', color: Colors.muted },
  totalText: { fontSize: 17, fontWeight: '800', color: Colors.ink },
  bold: { fontWeight: '800' },
});
