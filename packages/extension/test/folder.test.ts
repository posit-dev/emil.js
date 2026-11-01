import { describe, expect, test } from 'vitest';
import {
  ExtensionFolderError,
  loadExtensionFolder,
  type ExtensionFileReader,
} from '../src/index.js';

/** An in-memory reader: files by path, modules by path. */
function memory(
  files: Record<string, string>,
  modules: Record<string, unknown>,
): ExtensionFileReader {
  return {
    readText: (path) => files[path],
    importModule: async (path) => modules[path],
  };
}

describe('loadExtensionFolder', () => {
  const index = { default: { name: 'box', apiVersion: 1 } };

  test('reads index.js and fills each field from its sibling file', async () => {
    const reader = memory(
      {
        'ext/box/index.js': '',
        'ext/box/style.css': '.a{}',
        'ext/box/runtime.js': 'export default () => {}',
        'ext/box/template.md': '# t',
      },
      { 'ext/box/index.js': index },
    );
    expect(await loadExtensionFolder('ext/box', reader)).toEqual({
      name: 'box',
      apiVersion: 1,
      css: '.a{}',
      runtime: { code: 'export default () => {}' },
      templates: '# t',
    });
  });

  test('every sibling file is optional', async () => {
    const reader = memory(
      { 'ext/box/index.js': '' },
      { 'ext/box/index.js': index },
    );
    expect(await loadExtensionFolder('ext/box', reader)).toEqual({
      name: 'box',
      apiVersion: 1,
    });
  });

  test('keeps the runtime flags index.js set next to a runtime.js', async () => {
    const reader = memory(
      { 'ext/box/index.js': '', 'ext/box/runtime.js': 'code' },
      {
        'ext/box/index.js': {
          default: {
            name: 'box',
            apiVersion: 1,
            runtime: { enhancement: true },
          },
        },
      },
    );
    expect((await loadExtensionFolder('ext/box', reader)).runtime).toEqual({
      enhancement: true,
      code: 'code',
    });
  });

  test('accepts a module namespace with no default export being the extension itself', async () => {
    const reader = memory(
      { 'ext/box/index.js': '' },
      { 'ext/box/index.js': { name: 'bare', apiVersion: 1 } },
    );
    expect((await loadExtensionFolder('ext/box', reader)).name).toBe('bare');
  });

  test('does not mutate the module the host imported', async () => {
    const original = { name: 'box', apiVersion: 1 };
    const reader = memory(
      { 'ext/box/index.js': '', 'ext/box/style.css': '.a{}' },
      { 'ext/box/index.js': { default: original } },
    );
    await loadExtensionFolder('ext/box', reader);
    expect(original).toEqual({ name: 'box', apiVersion: 1 });
  });

  test.each([
    ['css', 'style.css', { css: '.x{}' }],
    ['runtime.code', 'runtime.js', { runtime: { code: 'x' } }],
    ['templates', 'template.md', { templates: '# x' }],
  ])(
    'a field set in index.js and by a sibling file is an error (%s)',
    async (field, file, extra) => {
      const reader = memory(
        { 'ext/box/index.js': '', [`ext/box/${file}`]: 'sibling' },
        {
          'ext/box/index.js': {
            default: { name: 'box', apiVersion: 1, ...extra },
          },
        },
      );
      await expect(loadExtensionFolder('ext/box', reader)).rejects.toThrow(
        new RegExp(
          `"box" sets \`${field.replace('.', '\\.')}\` in index\\.js and also has ${file.replace('.', '\\.')}`,
        ),
      );
    },
  );

  test('a folder without index.js is an error', async () => {
    const reader = memory({ 'ext/box/style.css': '.a{}' }, {});
    await expect(loadExtensionFolder('ext/box', reader)).rejects.toThrow(
      ExtensionFolderError,
    );
  });

  test('an index.js that exports something else is an error', async () => {
    const reader = memory(
      { 'ext/box/index.js': '' },
      { 'ext/box/index.js': { default: 'nope' } },
    );
    await expect(loadExtensionFolder('ext/box', reader)).rejects.toThrow(
      /default-export an extension object/,
    );
  });

  test('a trailing slash on the folder path is harmless', async () => {
    const reader = memory(
      { 'ext/box/index.js': '' },
      { 'ext/box/index.js': index },
    );
    expect((await loadExtensionFolder('ext/box/', reader)).name).toBe('box');
  });
});
