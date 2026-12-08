'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  ValidationError,
  isEmail,
  passwordProblem,
  requireFields,
  cleanString,
  toNumber,
  toStringArray,
  oneOf,
  toBoolean,
  parsePagination,
} = require('../src/utils/validators');

test('email validation', () => {
  assert.ok(isEmail('2023251023.pankaj@ug.sharda.ac.in'));
  assert.ok(isEmail('a@b.co'));
  assert.ok(!isEmail('no-at-sign'));
  assert.ok(!isEmail('two@@at.com'));
  assert.ok(!isEmail('trailing@dot.'));
  assert.ok(!isEmail(''));
  assert.ok(!isEmail(undefined));
});

test('password rules', () => {
  assert.equal(passwordProblem('Passw0rdd'), null);
  assert.match(passwordProblem('short1'), /at least 8/);
  assert.match(passwordProblem('alllettersonly'), /letter and one digit/);
  assert.match(passwordProblem('12345678'), /letter and one digit/);
  assert.match(passwordProblem(undefined), /at least 8/);
});

test('requireFields throws listing every missing field', () => {
  assert.doesNotThrow(() => requireFields({ a: 1, b: 'x' }, ['a', 'b']));
  try {
    requireFields({ a: 1 }, ['a', 'b', 'c']);
    assert.fail('should have thrown');
  } catch (error) {
    assert.ok(error instanceof ValidationError);
    assert.equal(error.status, 422);
    assert.deepEqual(error.details.missing, ['b', 'c']);
  }
});

test('requireFields treats blank strings as missing', () => {
  assert.throws(() => requireFields({ name: '   ' }, ['name']), ValidationError);
});

test('cleanString trims and caps length', () => {
  assert.equal(cleanString('  hello  '), 'hello');
  assert.equal(cleanString(''), undefined);
  assert.equal(cleanString(42), undefined);
  assert.equal(cleanString('abcdef', { maxLength: 3 }), 'abc');
});

test('toNumber enforces range', () => {
  assert.equal(toNumber('42'), 42);
  assert.equal(toNumber(undefined), undefined);
  assert.equal(toNumber(''), undefined);
  assert.throws(() => toNumber('abc'), ValidationError);
  assert.throws(() => toNumber(5, { min: 10 }), ValidationError);
  assert.throws(() => toNumber(50, { max: 10 }), ValidationError);
});

test('toStringArray normalises single values and caps size', () => {
  assert.deepEqual(toStringArray('CSE'), ['CSE']);
  assert.deepEqual(toStringArray(['CSE', ' IT ', '']), ['CSE', 'IT']);
  assert.equal(toStringArray(undefined), undefined);
  assert.equal(toStringArray(new Array(100).fill('x'), { maxItems: 5 }).length, 5);
});

test('oneOf is case-insensitive and returns the canonical value', () => {
  assert.equal(oneOf('obc', ['GENERAL', 'OBC']), 'OBC');
  assert.equal(oneOf(undefined, ['A']), undefined);
  assert.throws(() => oneOf('XYZ', ['GENERAL', 'OBC']), ValidationError);
});

test('toBoolean accepts the usual truthy spellings', () => {
  assert.equal(toBoolean(true), true);
  assert.equal(toBoolean('yes'), true);
  assert.equal(toBoolean('TRUE'), true);
  assert.equal(toBoolean('0'), false);
  assert.equal(toBoolean('no'), false);
  assert.equal(toBoolean(undefined), undefined);
});

test('pagination cannot be abused', () => {
  assert.deepEqual(parsePagination({}), { page: 1, limit: 20, skip: 0 });
  assert.deepEqual(parsePagination({ page: 3, limit: 10 }), { page: 3, limit: 10, skip: 20 });
  assert.equal(parsePagination({ limit: 100000 }).limit, 100);
  assert.equal(parsePagination({ page: -5 }).page, 1);
  assert.equal(parsePagination({ page: 'abc' }).page, 1);
  assert.equal(parsePagination({ limit: 0 }).limit, 20);
});
