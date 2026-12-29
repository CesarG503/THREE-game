import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/client/ui/actors/studio/StudioView.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const sandbox = { exports: {}, require: () => ({}), window: { innerWidth: 1280 } };
vm.runInNewContext(compiled, sandbox);
const view = new sandbox.exports.StudioView({});
const state = { maximized: false, castOpen: false, inspectorOpen: true, transport: null };
const plain = value => JSON.parse(JSON.stringify(value));

test('insets follow the cast, inspector, transport and maximized state', () => {
	for (const width of [1280, 1500, 1920]) for (const castOpen of [false, true]) for (const inspectorOpen of [false, true]) for (const transport of [null, {}]) for (const maximized of [false, true]) {
		sandbox.window.innerWidth = width;
		const result = plain(view.insets({ ...state, castOpen, inspectorOpen, transport, maximized }));
		assert.deepEqual(result, { top: 44, left: maximized ? 0 : castOpen && width >= 1500 ? 184 : 48, right: maximized ? 0 : !inspectorOpen ? 40 : width >= 1700 ? 300 : 292, bottom: !maximized && transport ? 44 : 0 });
	}
});

test('the default layout keeps at least seventy percent of the map width', () => {
	for (const width of [1280, 1920]) {
		sandbox.window.innerWidth = width;
		const { left, right } = view.insets({ ...state, castOpen: width >= 1500 });
		assert.ok((width - left - right) / width >= .7);
	}
});
