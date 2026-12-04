import assert from 'node:assert/strict';
import test from 'node:test';
import {z} from 'zod';
import {AjvJsonSchemaValidator} from '@modelcontextprotocol/server/validators/ajv';
import {toolOutputObject} from '../build/server/toolOutput.js';
import {BusinessInfoService} from '../build/services/businessInfoService.js';
import {createGetLocationDetailsTool, createGetLocationAttributesTool} from '../build/server/tools/businessInfoTools.js';

// The server registers each simple tool's outputSchema through toolOutputObject and the SDK validates the
// tool's structuredContent against the JSON Schema of that object, the same check run here.
function declared(tool) {
    return new AjvJsonSchemaValidator().getValidator(z.toJSONSchema(toolOutputObject(tool.schema.outputSchema), {io: 'output'}));
}

test('structured content of the location tools satisfies their declared output schema', async (t) => {
    t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected external request'); });
    const svc = new BusinessInfoService(null, true);
    const location = 'accounts/mock123/locations/loc456';
    for (const create of [createGetLocationDetailsTool, createGetLocationAttributesTool]) {
        const tool = create(svc);
        const validate = declared(tool);
        const result = await tool.handler({locationName: location});
        assert.equal(result.isError, undefined);
        const verdict = validate(result.structuredContent);
        assert.ok(verdict.valid, tool.schema.title + ': ' + verdict.errorMessage);
    }
    // The fields the marketing role reads survive in the returned structure.
    const details = (await createGetLocationDetailsTool(svc).handler({locationName: location})).structuredContent;
    assert.equal(typeof details.title, 'string');
    assert.ok(details.categories);
});

test('a closed output object rejects the same structure, so the guard is not vacuous', async () => {
    const svc = new BusinessInfoService(null, true);
    const tool = createGetLocationDetailsTool(svc);
    const strict = new AjvJsonSchemaValidator().getValidator(z.toJSONSchema(z.object({name: z.string().optional()}), {io: 'output'}));
    const result = await tool.handler({locationName: 'accounts/mock123/locations/loc456'});
    assert.equal(strict(result.structuredContent).valid, false);
});
