import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/client/ui/inspector/DoorSection.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source.replace("import { syncDoorBody } from '../../utils/Doors';", 'const syncDoorBody = () => {};'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const { doorMotion, doorCharacters } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const piece = (id, signal, door = false) => ({ userData: { uuid: id, logicProperties: { hinge: { x: 1 }, ...(door ? { door: { characters: false } } : {}), sequences: [{ relative: true, triggerSignals: signal ? [signal] : [], waypoints: [{ turn: 90, delay: 2 }, { turn: 0 }] }] } } });

test('la hoja y dos pomos cambian juntos sin alterar otras puertas ni los valores anteriores', () => {
    const leaf = piece('hoja', null, true), knob1 = piece('pomo1', 'hoja'), knob2 = piece('pomo2', 'hoja');
    const other = piece('otra', null, true), otherKnob = piece('otro', 'otra');
    const pieces = [leaf, knob1, knob2, other, otherKnob];
    const before = pieces.map(p => p.userData.logicProperties);
    const snapshot = structuredClone(before);
    const updates = doorMotion(leaf, pieces, { delay: 5, reverse: true });
    assert.deepEqual(updates.map(u => u.piece), [leaf, knob1, knob2]);
    for (const { properties } of updates) {
        assert.equal(properties.sequences[0].waypoints[0].delay, 5);
        assert.equal(properties.sequences[0].waypoints[0].turn, -90);
    }
    assert.deepEqual(before, snapshot);
    assert.equal(other.userData.logicProperties, before[3]);
    assert.equal(otherKnob.userData.logicProperties, before[4]);
    const changed = doorCharacters(before[0], true);
    assert.equal(changed.door.characters, true);
    assert.equal(before[0].door.characters, false);
    assert.notEqual(changed, before[0]);
    assert.notEqual(changed.door, before[0].door);
});
