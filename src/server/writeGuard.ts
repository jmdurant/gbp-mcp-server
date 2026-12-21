export const GBP_WRITE_TOOLS = new Set<string>([
    'post_reply',
    'delete_review_reply',
    'create_local_post',
    'update_local_post',
    'delete_local_post',
    'create_media',
    'start_media_upload',
    'delete_media',
    'update_location',
    'update_services',
    'set_attributes',
    'upsert_answer',
    'delete_answer',
    'delete_question',
]);

function truthy(value: string | undefined): boolean {
    if (!value) return false;
    return ['1', 'true', 'yes'].includes(value.trim().toLowerCase());
}

export function isGbpWriteBlocked(env: NodeJS.ProcessEnv = process.env): boolean {
    return (
        truthy(env.GBP_READ_ONLY) ||
        truthy(env.GBP_DRY_RUN) ||
        truthy(env.OPENEMR_MCP_SIMCLINIC_MODE)
    );
}

export function guardGbpWrite(
    toolName: string,
    env: NodeJS.ProcessEnv = process.env
): { isError: true; content: Array<{ type: 'text'; text: string }> } | null {
    if (!GBP_WRITE_TOOLS.has(toolName) || !isGbpWriteBlocked(env)) {
        return null;
    }
    return {
        isError: true,
        content: [
            {
                type: 'text',
                text: JSON.stringify({
                    error: 'gbp_write_blocked_in_dry_run',
                    tool: toolName,
                    message:
                        'Mutating GBP tools are blocked while GBP_READ_ONLY, GBP_DRY_RUN, or OPENEMR_MCP_SIMCLINIC_MODE is enabled. Preserve the approved review draft without publishing.',
                }),
            },
        ],
    };
}
