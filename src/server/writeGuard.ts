// One classification for discovery, annotations and execution. A new registration
// must explicitly declare whether it can change the public business profile.
export const GBP_TOOL_ACCESS = {
    list_locations: 'read',
    get_unreplied_reviews: 'read',
    generate_reply: 'read',
    post_reply: 'write',
    get_review_day_stats: 'read',
    delete_review_reply: 'write',
    get_local_posts: 'read',
    create_local_post: 'write',
    update_local_post: 'write',
    delete_local_post: 'write',
    get_media: 'read',
    create_media: 'write',
    start_media_upload: 'write',
    delete_media: 'write',
    get_daily_metrics: 'read',
    get_multi_daily_metrics: 'read',
    get_search_keywords: 'read',
    get_location_details: 'read',
    get_location_attributes: 'read',
    get_available_attributes: 'read',
    get_services: 'read',
    get_categories: 'read',
    get_batch_categories: 'read',
    get_verifications: 'read',
    update_location: 'write',
    update_services: 'write',
    set_attributes: 'write',
    get_questions: 'read',
    upsert_answer: 'write',
    delete_answer: 'write',
    delete_question: 'write',
} as const;

export type GbpToolName = keyof typeof GBP_TOOL_ACCESS;
export const GBP_WRITE_TOOLS: ReadonlySet<string> = new Set(
    Object.entries(GBP_TOOL_ACCESS).filter(([, mode]) => mode === 'write').map(([name]) => name)
);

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
