/**
 * Output-schema wrapper for the "simple" tools. Google resources carry more fields than
 * a tool documents (a Location has title, phoneNumbers, categories, hours, ...), so the
 * declared shape lists what callers rely on and still admits the rest. A closed object
 * made the SDK reject the tool's own structuredContent ("data must NOT have additional
 * properties").
 */
import { z } from 'zod';

export function toolOutputObject<T extends z.ZodRawShape>(shape: T) {
    return z.looseObject(shape);
}
