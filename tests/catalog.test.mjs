import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { GBP_TOOL_ACCESS, GBP_WRITE_TOOLS } from '../build/server/writeGuard.js';

// Exercise the public entry point. No Google credentials, configuration files or
// network calls are needed. Never try a mutation in a write-enabled session.
async function connect(t, flags, modern) {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../build/index.js', import.meta.url))], {
        cwd: tmpdir(),
        env: { NODE_ENV: 'test', LOG_LEVEL: 'error', DOTENV_CONFIG_PATH: '/dev/null', ...flags },
        stdio: ['pipe', 'pipe', 'ignore'],
    });
    const closed = once(child, 'close');
    t.after(async () => {
        child.stdin.end();
        if (child.exitCode === null) child.kill();
        await closed;
    });
    const output = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const info = { name: 'test', version: '1.0' };
    const meta = {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientInfo': info,
        'io.modelcontextprotocol/clientCapabilities': {},
    };
    let id = 0;
    function send(request) {
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...request }) + '\n');
    }
    async function request(method, params = {}) {
        send({ id: ++id, method, params: modern ? { ...params, _meta: meta } : params });
        while (true) {
            const next = await output.next();
            assert.equal(next.done, false, 'server exited before replying to ' + method);
            const message = JSON.parse(next.value);
            if (message.id === id) return message;
        }
    }
    if (modern) {
        assert.ok((await request('server/discover')).result?.capabilities?.tools);
    } else {
        assert.ok((await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: info })).result);
        send({ method: 'notifications/initialized' });
    }
    return request;
}

for (const [mode, flags, modern] of [
    ['write-enabled mock', {}, true],
    ['read-only', { GBP_READ_ONLY: '1' }, true],
    ['dry run', { GBP_DRY_RUN: 'yes' }, true],
    ['simulation', { OPENEMR_MCP_SIMCLINIC_MODE: 'true' }, true],
    ['legacy simulation', { OPENEMR_MCP_SIMCLINIC_MODE: '1' }, false],
]) {
    test('discovery and execution agree in ' + mode, { timeout: 15000 }, async t => {
        const request = await connect(t, flags, modern);
        const restricted = Object.keys(flags).length > 0;
        const tools = (await request('tools/list')).result.tools;
        assert.deepEqual(tools.map(t => t.name).sort(),
            Object.keys(GBP_TOOL_ACCESS).filter(k => !restricted || !GBP_WRITE_TOOLS.has(k)).sort());
        // The public write surface must never slip into the read-only set,
        // even if someone inadvertently changes the shared classification.
        for (const name of ['post_reply', 'upsert_answer', 'update_location', 'update_services',
            'set_attributes', 'start_media_upload', 'create_media', 'create_local_post',
            'update_local_post', 'delete_review_reply', 'delete_local_post', 'delete_media',
            'delete_answer', 'delete_question']) {
            assert.equal(tools.some(tool => tool.name === name), !restricted, name);
        }
        for (const tool of tools) {
            assert.equal(tool.annotations.readOnlyHint, !GBP_WRITE_TOOLS.has(tool.name), tool.name);
        }
        const prompts = (await request('prompts/list')).result.prompts;
        assert.equal(prompts.some(p => p.name === 'manage_pending_reviews'), !restricted);
        assert.ok(tools.some(t => t.name === 'get_questions'));
        const read = await request('tools/call', { name: 'list_locations', arguments: {} });
        assert.ok(read.result && !read.result.isError);
        if (!restricted) return;
        for (const name of GBP_WRITE_TOOLS) {
            const args = name === 'post_reply'
                ? { locationName: 'locations/test', reviewId: 'test', replyText: 'synthetic' }
                : name === 'upsert_answer' ? { questionName: 'locations/test/questions/test', text: 'synthetic' } : {};
            const result = await request('tools/call', { name, arguments: args });
            assert.ok(result.error || result.result?.isError, name);
        }
    });
}
