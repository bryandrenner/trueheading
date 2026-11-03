import { describe, expect, it } from 'vitest'
import { UnsupportedSchemaError, validate } from './json-schema.ts'

const SCHEMA = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'A schema',
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string', description: 'A name' },
    nested: {
      type: 'object',
      additionalProperties: false,
      properties: { leaf: { type: 'string' } },
    },
  },
}

describe('validate', () => {
  it('accepts a value that fits', () => {
    const value = { name: 'a', nested: { leaf: 'b' } }

    expect(validate(value, SCHEMA)).toEqual([])
  })

  it('accepts a value without its optional properties', () => {
    expect(validate({}, SCHEMA)).toEqual([])
  })

  it('names a property of the wrong type', () => {
    expect(validate({ name: 1 }, SCHEMA)).toEqual(['name must be a string'])
  })

  it('names an unknown property', () => {
    expect(validate({ color: 'red' }, SCHEMA)).toEqual([
      "color isn't a known setting",
    ])
  })

  it('names a nested field by its path', () => {
    expect(validate({ nested: { leaf: 1, other: 'a' } }, SCHEMA)).toEqual([
      'nested.leaf must be a string',
      "nested.other isn't a known setting",
    ])
  })

  it('reports every problem', () => {
    expect(validate({ name: 1, nested: 'a', color: 'red' }, SCHEMA)).toEqual([
      'name must be a string',
      'nested must be an object',
      "color isn't a known setting",
    ])
  })

  it.each([[[]], ['a'], [1], [null]])('refuses %j as an object', (value) => {
    expect(validate(value, SCHEMA)).toEqual([
      'The whole value must be an object',
    ])
  })

  it('allows unknown properties unless the schema forbids them', () => {
    expect(validate({ color: 'red' }, { type: 'object' })).toEqual([])
  })

  it("doesn't take an inherited name for a declared property", () => {
    expect(validate({ toString: 'a' }, SCHEMA)).toEqual([
      "toString isn't a known setting",
    ])
  })

  it('names each required property that is missing', () => {
    const schema = {
      type: 'object',
      properties: {
        ops: {
          type: 'object',
          required: ['awsProfile', 'environment'],
          properties: {
            awsProfile: { type: 'string' },
            environment: { type: 'string' },
          },
        },
      },
    }

    expect(validate({}, schema)).toEqual([])
    expect(validate({ ops: { awsProfile: 'a' } }, schema)).toEqual([
      'ops.environment is required',
    ])
    expect(validate({ ops: {} }, schema)).toEqual([
      'ops.awsProfile is required',
      'ops.environment is required',
    ])
  })

  it('names a required property at the top level', () => {
    expect(validate({}, { type: 'object', required: ['name'] })).toEqual([
      'name is required',
    ])
  })

  it('sees a property named __proto__', () => {
    const value: unknown = JSON.parse('{ "__proto__": "a" }')

    expect(validate(value, SCHEMA)).toEqual(["__proto__ isn't a known setting"])
  })

  it.each([
    ['a keyword it does not know', { minimum: 1 }, 'minimum'],
    ['required that is not a list of names', { required: 'a' }, 'required "a"'],
    [
      'a required list holding other than names',
      { required: [1] },
      'required [1]',
    ],
    ['a type it does not know', { type: 'number' }, 'number'],
    ['a schema for additional properties', { additionalProperties: {} }, '{}'],
    [
      'a true for additional properties',
      { additionalProperties: true },
      'true',
    ],
    ['properties that are not an object', { properties: [] }, '[]'],
    ['a property schema that is not an object', { properties: { a: 1 } }, '1'],
    [
      'an unknown keyword nested in a property',
      { properties: { a: { enum: ['b'] } } },
      'enum',
    ],
  ])('refuses %s, whatever the value', (_case, schema, detail) => {
    expect(() => validate({}, schema)).toThrow(UnsupportedSchemaError)
    expect(() => validate({}, schema)).toThrow(detail)
  })
})
