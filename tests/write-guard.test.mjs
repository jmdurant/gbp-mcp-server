import assert from 'node:assert/strict';
import test from 'node:test';
import { GBP_WRITE_TOOLS, guardGbpWrite, isGbpWriteBlocked } from '../build/server/writeGuard.js';

test('write guard allows writes when no dry-run or simulation flags are set', () => {
    const env = {};
    assert.equal(isGbpWriteBlocked(env), false);
    for (const tool of GBP_WRITE_TOOLS) {
        assert.equal(guardGbpWrite(tool, env), null);
    }
});

test('write guard blocks every mutating GBP tool in SimClinic or read-only/dry-run mode while allowing reads', () => {
    for (const env of [
        { GBP_READ_ONLY: '1' },
        { GBP_DRY_RUN: 'true' },
        { OPENEMR_MCP_SIMCLINIC_MODE: 'true' },
    ]) {
        assert.equal(isGbpWriteBlocked(env), true);
        for (const tool of GBP_WRITE_TOOLS) {
            const blocked = guardGbpWrite(tool, env);
            assert.ok(blocked, `${tool} should be blocked`);
            assert.equal(blocked.isError, true);
            const payload = JSON.parse(blocked.content[0].text);
            assert.equal(payload.error, 'gbp_write_blocked_in_dry_run');
            assert.equal(payload.tool, tool);
        }
        for (const readTool of [
            'list_locations',
            'get_unreplied_reviews',
            'generate_reply',
            'get_questions',
            'get_local_posts',
            'get_multi_daily_metrics',
            'get_location_details',
        ]) {
            assert.equal(guardGbpWrite(readTool, env), null, `${readTool} must remain allowed`);
        }
    }
});
